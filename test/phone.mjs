// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * A phone's app around lib/host.js, at the made-up watch: the events it gives, the radio it has, and all that it is
 * told. It finds the watch again as an app does, by the name of the program it is asked for, and past PATIENCE by
 * any of the watch's names. host.test.mjs says what has to come of it.
 *
 * Run as a program, with node --experimental-vm-modules, it does CASES with the library in a world that has the
 * language and nothing else, and prints what came of each.
 */
import { inflateRawSync } from 'node:zlib';

import { Clock } from './clock.mjs';
import { Watch, radio } from './fakewatch.mjs';
import { heldCrypto } from './new-page.mjs';
import { PACKAGES, ram } from './user.mjs';

const PATIENCE = 12000;
const NAMES = { 'Janus Boot Manager': 'jbm', JanusOS: 'janus' };

export const FILES = {
  janus: ram('JanusOS 0.9.5-dev'), jbm: ram('Janus Boot Manager 0.9.7-dev'),
  // A program with no name of ours; for a watch that is not said; for the other watch
  own: ram('something else', ''), unsaid: ram('JanusOS 0.9.5-dev', ''), other: ram('JanusOS 0.9.5-dev', 'hk10promax'),
  install: PACKAGES.install, self: PACKAGES['self-update'],
};

export class Phone {
  // lib, its host.js; watch, fakewatch.mjs's options, and near, those of one that somebody else has near by; key,
  // { key, seconds }, K that the phone has
  constructor(lib, { near = null, ...watch }, { key = null, store } = {}) {
    Object.assign(this, { lib, key, store, clock: new Clock() });
    const there = (o) => {
      const w = new Watch({ session: {}, ...o, clock: this.clock.realm() });
      radio(w);
      return w;
    };
    this.w = there(watch);
    this.near = near && there(near);
    this.crypto = heldCrypto(this.clock);
    this.realm = this.clock.realm();
    this.dev = null;
  }

  /**
   * One action to its end: { ...the result, said, events, back }: what was said, as { t, ... } and in short, one after
   * the other, and whether main() came back at the host's last event.
   *
   * @param more  whatever main() takes besides; at(event, phone), called at all that is said; minutes, given up after
   */
  async act(action, file, { at = () => {}, minutes = 30, ...more } = {}) {
    const { clock, realm, w, near } = this, queue = [], timers = new Map(), said = [];
    let waiter = null, tries = null;
    const happened = (e) => { queue.push(e); waiter?.(); };
    const wait = (ms) => new Promise((r) => realm.setTimeout(r, ms));
    const heard = new Map();
    const hears = (dev) => {
      if (heard.has(dev)) return;
      const bytes = (e) => happened({ t: 'bytes', b: new Uint8Array(e.target.value.buffer.slice(e.target.value.byteOffset, e.target.value.byteOffset + e.target.value.byteLength)) });
      const gone = () => happened({ t: 'gone' });
      dev.ch.addEventListener('characteristicvaluechanged', bytes);
      dev.addEventListener('gattserverdisconnected', gone);
      heard.set(dev, () => {
        dev.ch.removeEventListener('characteristicvaluechanged', bytes);
        dev.removeEventListener('gattserverdisconnected', gone);
      });
    };
    // The watch the user picked first, then whichever goes by the name, the one near by before ours. A program from
    // RAM is no device known from before, and one that was not it is only tried again if there is no other for a while
    const around = (wanted, late) => {
      const all = (wanted && near ? [near, w] : [w]).filter((x) => x.reachable && x.dev).map((x) => x.dev);
      const by = all.filter((dev) => !wanted || late || (NAMES[dev.name] ?? 'stock') === wanted);
      const sent = said.some((e) => e.what === 'start');
      return by.find((dev) => dev !== this.dev) ?? (sent && !late ? undefined : by[0]);
    };
    const connect = async (wanted) => {
      const me = tries = {}, since = realm.now();
      while (tries === me) {
        const dev = around(wanted, realm.now() - since > PATIENCE);
        if (dev) {
          hears(dev);
          const ok = await dev.gatt.connect().then(() => true, () => false);
          if (tries !== me) return ok && dev.gatt.disconnect();
          if (ok) {
            tries = null;
            this.dev = dev;
            return happened({ t: 'up', name: dev.name, mtu: 244 });
          }
        }
        await wait(300);
      }
      return undefined;
    };
    this.stop = () => happened({ t: 'stop' });
    const host = {
      now: () => realm.now(),
      timer: (id, ms) => { timers.set(id, realm.setTimeout(() => { timers.delete(id); happened({ t: 'timer', id }); }, ms)); },
      clear: (id) => { realm.clearTimeout(timers.get(id)); timers.delete(id); },
      next: async () => {
        while (!queue.length) await new Promise((r) => { waiter = r; });
        return queue.shift();
      },
      send: (bytes) => (this.dev?.gatt.connected ? this.dev.ch.writeValueWithoutResponse(new Uint8Array(bytes)) : new Promise(() => {})),
      disconnect: () => { tries = null; this.dev?.gatt.disconnect(); },
      reconnect: (wanted) => { this.asked.push(wanted); connect(wanted); },
      inflate: (b) => new Uint8Array(inflateRawSync(b)),
      crypto: this.crypto,
      store: this.store,
      say: (e) => {
        said.push(JSON.parse(JSON.stringify(e)));
        at(said.at(-1), this);
      },
    };
    this.asked = [];
    const { came } = w, t0 = clock.t;
    let back = false, failed = null;
    connect(null);
    this.lib.main(host, FILES[file] ?? file, { action, ...(this.key && { key: this.key }), ...more }).then(() => { back = true; }, (e) => { failed = e; });
    const over = () => said.at(-1)?.t === 'result';
    await clock.until(() => over() || failed, minutes * 60000);
    if (failed) throw failed;
    const ms = clock.t - t0, open = back;
    // Nothing more comes of it, whatever the watch does
    const asked = this.asked.length;
    await clock.pass(20000);
    const quiet = over() && this.asked.length === asked && !this.dev?.gatt.connected && !timers.size;
    happened({ t: 'end' });
    await clock.pass(10);
    for (const off of heard.values()) off();
    const result = over() ? said.at(-1) : null;
    return { ...result, said, short: short(said), quiet, back: !open && back, ms, sent: w.came - came };
  }
}

// What was said, one word each, without what follows on itself
function short(said) {
  const words = said.map((e) => (e.t === 'progress' ? e.what : e.t));
  return words.filter((x, i) => x !== words[i - 1]).join(' ');
}

const JANUS = { program: 'janus', installed: true, takenOver: true }, HELPER = { program: 'jbm', installed: true, takenOver: true };
export const SAME = { program: 'janus', installed: true, takenOver: true, janusVersion: '0.9.5-dev' };
const stopAt = (percent) => ({ at: (e, p) => { if (e.what === 'send' && e.percent >= percent) p.stop(); } });

// Those done in both worlds: [watch, action, file, more]
export const CASES = {
  'from JanusOS': [JANUS, 'load-ram', 'janus'],
  'from JBM': [HELPER, 'load-ram', 'janus'],
  'JBM at its second address': [{ ...JANUS, moves: true }, 'load-ram', 'jbm'],
  'no key kept over a restart': [{ ...JANUS, forgets: true }, 'load-ram', 'janus'],
  'another watch that runs the same': [{ ...JANUS, near: SAME }, 'load-ram', 'janus'],
  'the link lost': [{ ...JANUS, faults: { dropAtWrite: 16 } }, 'load-ram', 'janus'],
  stopped: [JANUS, 'load-ram', 'janus', stopAt(30)],
  'the number refused': [{ ...JANUS, session: { user: 'refuses' } }, 'load-ram', 'janus'],
  'a watch nobody knows': [{ program: 'jbm', model: 'unknown', name: 'HK10 ULTRA3' }, 'load-ram', 'own', { agreed: true }],
  'an update': [{ ...JANUS, newVersion: '0.9.1' }, 'update', 'install'],
};

// What came of one, without what is another each time
export async function play(lib, [watch, action, file, more]) {
  const p = new Phone(lib, watch), r = await p.act(action, file, more);
  return JSON.parse(JSON.stringify({ ...r, said: r.said.map((e) => (e.t === 'number' ? { ...e, digits: e.digits.length } : e)),
    log: p.w.log, flash: p.w.flash, asked: p.asked, runs: p.w.inRam }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { bareLibrary } = await import('./bare.mjs');
  const { host } = await bareLibrary(), out = {};
  for (const [name, c] of Object.entries(CASES)) out[name] = await play(host, c);
  console.log(JSON.stringify(out));
}
