// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The tests' made-up watch (../fakewatch.mjs) for somebody to look at: it takes as long over each thing as a
 * real one and its link is as slow; it can be out of reach, or low on battery; and there is somebody at it, who
 * allows a connection unless the user of the demo is quicker.
 */
import { SCREEN } from '../../lib/remote.js';
import { Watch, radio } from '../fakewatch.mjs';
import { HELPER } from '../releases.mjs';
import { SIZE } from './packages.mjs';

// ms the watch's own firmware takes for the boot manager, and JBM for JanusOS: the page's bytes come as slowly
const HELPER_MS = 20000, JANUS_MS = 150000;

// A real chip has 2048 blocks of 64 pages, a page each 15.6 ms at best: 34 minutes. In a chip of fewer blocks a
// page takes longer, so that all of it takes as long
export const BLOCKS = { real: 2048, quick: 64 };
const PAGE_MS = 15.6, PAGE_DELAY_MS = 4;

// What a real watch takes longer over than the made-up one: which of its waits on a screen, and how many times as
// long. The others, as that before it is back at its menu, stay as short as the page expects them
const SLOWER = {
  [SCREEN.BACKING_UP]: { ms: [PAGE_DELAY_MS], by: (w) => ((BLOCKS.real / w.nand.blocks) * PAGE_MS) / PAGE_DELAY_MS },
  // The first time the watch is taken over
  [SCREEN.PREPARING]: { ms: [300], by: (w) => (w.takenOver ? 5 : 55) },
  [SCREEN.ERASING]: { ms: [60], by: () => 4 },
  // The checks, and as long again for the start
  [SCREEN.VERIFYING]: { ms: [200, 400], by: () => 40 },
};
const RESTART = { ms: [500], by: () => 8 };

// After its number came up; and somebody who refuses has had a look at it first
const ALLOWS_MS = 6000, REFUSES_MS = 2500;
const LOW = 30, FULL = 80, RISE_MS = 700;

export class DemoWatch {
  /**
   * @param clock  DemoClock
   * @param o      fakewatch.mjs's options; kept, of one before a reload
   */
  constructor(clock, { kept = null, ...o }) {
    this.clock = clock;
    // What is done to it: away until then, or for good; the numbers it refuses next; its battery low, and rising
    this.awayUntil = 0;
    this.gone = !!kept?.gone;
    this.refuses = kept?.refuses ?? 0;
    this.rises = !!kept?.rises;
    this.number = null;
    this.onAsk = null;
    // The bytes that came over the link there is
    this.came = { link: null, bytes: 0 };
    const time = clock.realm();
    const w = this.w = new Watch({ delayMs: PAGE_DELAY_MS, trials: true, newInfo: 7, ...o, ...kept?.o, session: { clock: time, user: (digits) => this._asked(digits) },
      clock: { ...time, setTimeout: (fn, ms) => time.setTimeout(fn, ms * this._slower(ms)) } });
    // Whichever JanusOS it is, the boot manager is the newest, unless the state is one with another
    w.version = kept?.o.version ?? o.version ?? HELPER.version;
    w.selfVersion = HELPER.version;
    if (kept) Object.assign(w.trust, { ...kept.trust, key: kept.trust.key && Buffer.from(kept.trust.key) });
    // It keeps its own system from coming back once: the next time somebody asks for it, it does
    const restore = w.restore.bind(w);
    w.restore = () => {
      restore();
      w.refuses = null;
    };
    // Its own word on whether it is heard is one of three
    this.up = !this.silent;
    Object.defineProperty(w, 'reachable', { get: () => this.up && !this.gone && clock.t >= this.awayUntil, set: (up) => { this.up = up; } });
    this._rise();
  }

  // What it needs to go on after a reload of the demo, its link gone
  keep() {
    this.radio?.dispose();
    const { w, gone, refuses, rises } = this, { key, until, restarts } = w.trust;
    const { model, name, backupOnly, takenOver, places, installed, broken, battery, charging, version, janusVersion, ramLoad, inRam, moves, before, nand, janusInfo, failTrials } = w;
    return { gone, refuses, rises, trust: { key: key && [...key], until, restarts },
      o: { program: w.restarting ? 'jbm' : w.program, model, name, backupOnly, refuses: w.refuses, takenOver, places, installed, broken, battery, charging, version, janusVersion, ramLoad, inRam, moves, before, nand, janusInfo, failTrials, granted: [...w.granted] } };
  }

  // What was done to the one before it that has not to do with which program it runs
  like({ gone, refuses, rises, w }) {
    Object.assign(this, { gone, refuses, rises });
    Object.assign(this.w, { battery: w.battery, charging: w.charging, refuses: w.refuses });
  }

  _slower(ms) {
    const { w } = this, s = !this.up ? RESTART : w.program === 'jbm' ? SLOWER[w.v.screen] : null;
    return s?.ms.includes(ms) ? s.by(w) : 1;
  }

  // Its devices for a page that is loaded now; the links of the one before go
  listen() {
    this.radio?.dispose();
    this.radio = radio(this.w);
    for (const d of Object.values(this.radio.devices)) this._air(d);
  }

  // The browser's chooser. A JanusOS in RAM is a device that was not there as the page was loaded
  async picked() {
    const d = await this.radio.bluetooth.requestDevice();
    this._air(d);
    return d;
  }

  // What the page writes to a device comes one after the other, as slowly as over the air
  _air(d) {
    if (d.slow) return;
    d.slow = true;
    const { ch } = d, { clock } = this, write = ch.writeValueWithoutResponse.bind(ch);
    let free = 0;
    ch.writeValueWithoutResponse = async (b) => {
      const { link } = d, perMs = this.w.program === 'stock' ? SIZE.helper / HELPER_MS : (SIZE.program + SIZE.sys) / JANUS_MS;
      free = Math.max(free, clock.t) + b.byteLength / perMs;
      await new Promise((r) => this.w.trust.clock.setTimeout(r, free - clock.t));
      // Not over a link that came up since
      if (d.link !== link) throw new Error('GATT Server is disconnected');
      if (this.came.link !== link) this.came = { link, bytes: 0 };
      this.came.bytes += b.byteLength;
      return write(b);
    };
  }

  get linked() { return !!this.w.link?.up; }

  // A program of somebody's own runs from its RAM, which has no Bluetooth
  get silent() { return !!this.w.inRam && !this.w.inRam.program; }

  // How much of the boot manager its own firmware has, in percent; null while it takes none
  get takes() { return this.w.program === 'stock' && this.w.half ? Math.min(99, Math.floor((this.came.bytes * 100) / SIZE.helper)) : null; }

  // The chip: once a backup of it is under way it stays as it is
  chip(blocks) {
    const { w } = this;
    if (w.v.screen === SCREEN.BACKING_UP) return;
    w.nand.blocks = blocks;
    if (w.link) w.link.opts.nand.blocks = blocks;
  }

  // ---- somebody at the watch

  _asked(digits) {
    const refuses = this.refuses > 0, ms = refuses ? REFUSES_MS : ALLOWS_MS;
    if (refuses) this.refuses--;
    const mine = this.number = { digits, refuses, answeredAt: this.clock.t + ms, until: this.clock.t + 29000, session: this.w.link.session };
    this.w.trust.clock.setTimeout(() => { if (this.asks === mine) this.answer(!refuses); }, ms);
    this.onAsk?.();
    return 'by hand';
  }

  // The number on its screen now: { digits, refuses, answeredAt, until }, or null
  get asks() { return this.linked && this.number?.session === this.w.link.session && this.number.session.state === 'asking' ? this.number : null; }

  answer(allows) { this.asks?.session.answered(allows ? 'allows' : 'refuses'); }

  // ---- what happens to it

  away(ms) {
    this.awayUntil = this.clock.t + ms;
    this.w.dev?.drop();
  }

  setGone(gone) {
    this.gone = gone;
    if (gone) this.w.dev?.drop();
  }

  // As by its own button: what ran from RAM is gone, and what is installed is there again
  restarts() {
    const { w } = this;
    w.restart(!w.inRam ? w.program : w.installed && !w.broken ? 'janus' : 'jbm');
  }

  setCharger(on) { this.w.setBattery(this.w.battery, on); }

  setLow() {
    this.rises = true;
    this.w.setBattery(LOW, true);
  }

  // One percent after the other, while somebody can see it
  _rise() {
    this.w.trust.clock.setTimeout(() => {
      const { w } = this;
      if (this.rises && w.charging && this.linked && w.program === 'jbm') w.setBattery(w.battery + 1, true);
      if (w.battery >= FULL) this.rises = false;
      this._rise();
    }, RISE_MS);
  }

  // Put away for another one
  over() {
    this.radio?.dispose();
    this.w.trust.clock.kill?.();
  }
}
