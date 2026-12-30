// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The library for a program that is no browser, as a phone's app with a script engine in it: one action, from
 * its first connection to its end. All that happens comes in as one event after the other, by host.next(), and all
 * there is to show goes out as plain data, by host.say(). docs/library.md has both.
 *
 * The host connects. What for is decided here: what the watch is asked, whether an attempt may be made again,
 * whether it is the watch at all, and in which program that is left after what did not get to its end.
 */
import { Installer } from './install.js';
import { Keeper } from './keep.js';
import { leavesFlash, packageKind } from './kind.js';
import { needsJbm, openPackage } from './manifest.js';
import { readPackage } from './package.js';
import { DfuError, plain } from './reasons.js';
import { SCREEN } from './remote.js';
import { FAILED } from './rules.js';
import { PASSING, Session, WHO, keyId } from './session.js';
import { watchWords } from './watch-words.js';
import { answersAs, ownFirmware } from './watches.js';

// How long the first connection may be made anew; how long the watch has to show its screen, and to be there
// again after something failed; a program in RAM to be heard; and an install to be read back by JBM and to prove
// itself in three starts
const FIRST_MS = 60000;
const VIEW_MS = 10000;
const BACK_MS = 45000;
const RUNS_MS = 90000;
const TRIAL_MS = 300000;

// The actions there are, and what JBM does of them itself
const ACTIONS = ['load-ram', 'update'];
const SHOWN = [...ACTIONS, 'install'];

// The program that goes by a Bluetooth name
const programOf = (name) => (ownFirmware(name) ? 'stock' : name.startsWith('JanusOS') ? 'janus' : 'jbm');

// What a package file is, { kind, version, program, model, leavesFlash } (kind.js), before anything is done with it.
// Throws why it is none
export async function read(host, bytes) {
  const is = packageKind(await readPackage(bytes, (b) => host.inflate(b)));
  return { ...is, leavesFlash: leavesFlash(is) };
}

/**
 * One action. The host makes the first connection by itself; done once host.next() has given its last event.
 *
 * @param host   docs/library.md
 * @param bytes  the package file
 * @param o      action, one of ACTIONS: update goes from JanusOS, or from JBM's menu, where one before was cut short;
 *               release, one of the list's (manifest.js), and kind, 'janus' without it: what the file has to be.
 *               Without release it is a file the user picked themselves;
 *               watch, a key of watches.js, the one to update: the one the package is for without it;
 *               agreed, for load-ram: the user has said that the program was made for this watch;
 *               key, { key, seconds }: K, where the app has one with this watch already
 */
export async function main(host, bytes, o) {
  const timers = new Map();
  let count = 0;
  const clock = {
    now: () => host.now(),
    setTimeout: (fn, ms) => {
      timers.set(++count, fn);
      host.timer(count, ms);
      return count;
    },
    clearTimeout: (id) => {
      if (timers.delete(id)) host.clear(id);
    },
  };
  const run = new Run(host, clock, o);
  run.go(bytes).then(() => { for (const id of [...timers.keys()]) clock.clearTimeout(id); });
  for (;;) {
    const e = await host.next();
    switch (e.t) {
    case 'up': run.up(e); break;
    case 'gone': run.link?.gone(); break;
    case 'stop': run.stop(); break;
    case 'timer': {
      const fn = timers.get(e.id);
      timers.delete(e.id);
      fn?.();
      break;
    }
    case 'end': return;
    // A notification, { t: 'bytes', b } or its bytes alone
    default: run.link?.came(e.b ?? e);
    }
  }
}

// One connection, as session.js and install.js take it
class HostLink {
  constructor(host, clock, { name, mtu }) {
    Object.assign(this, { host, clock, name, mtu, connected: true, live: true, onNotify: null, onDisconnect: null });
    this.writes = new Set();
  }

  // Over with the link, also where the host leaves its own promise open then
  write(bytes) {
    if (!this.connected) return Promise.reject(new DfuError('link-gone'));
    return new Promise((yes, no) => {
      this.writes.add(no);
      new Promise((r) => { r(this.host.send(bytes)); }).then(yes, no).then(() => this.writes.delete(no));
    });
  }

  disconnect() { if (this.connected && this.live) this.host.disconnect(); }

  came(bytes) { if (this.connected) this.onNotify?.(bytes); }

  gone() {
    if (!this.connected) return;
    this.connected = false;
    for (const no of this.writes) no(new DfuError('link-gone'));
    this.onDisconnect?.();
  }
}

class Run {
  constructor(host, clock, o) {
    Object.assign(this, { host, clock, o, link: null, session: null, waits: [], last: '' });
    // Whether a connection was asked for and is not there yet; the user has pressed stop; why none is to be made any
    // more; whether anything was done with the watch yet; whether all of the package is there; whether the watch is on
    // its way back; the result was said
    this.looking = false;
    this.stopped = false;
    this.final = null;
    this.begun = false;
    this.whole = false;
    this.back = false;
    this.over = false;
    let kept = null;
    const memory = { get: async () => kept, set: async (v) => { kept = v; }, delete: async () => { kept = null; } };
    this.keys = new Keeper(host.store ?? memory, clock);
    this.installer = new Installer({ clock, picks: false, onChange: () => this._changed(), reconnect: () => this._reconnect() });
  }

  async go(bytes) {
    const { host, installer } = this, { f } = installer;
    const { why = null, now } = await this._act(bytes).catch((e) => ({ why: this.final ?? plain(e), now: this._seen() }));
    const version = f.conn === 'on' && now === f.program ? f.version?.replace(/^(JanusOS|Janus Boot Manager) /, '') : null;
    installer.disconnect();
    host.disconnect();
    this._say({ t: 'result', ok: !why, why, begun: this.begun, now, version: version ?? null });
    this.over = true;
  }

  // Where the watch is by what was last heard of it; null where nothing was
  _seen() {
    const { f } = this.installer;
    if (f.conn === 'on' && f.program) return f.program;
    return this.link && !this.begun ? programOf(this.link.name) : null;
  }

  // { why, now }: why it did not get to its end, if it did not, and which program the watch is in. Throws why it did
  // not begin
  async _act(bytes) {
    const { host, installer, o } = this, { f } = installer;
    if (!ACTIONS.includes(o.action)) throw new DfuError('no-such-action', { action: o.action });
    if (o.key) await this.keys.save(o.key.key, await keyId(host.crypto, o.key.key), o.key.seconds);
    const file = await this._file(bytes);
    if (o.action === 'update') installer.pick(o.watch ?? file.model);
    await this._when(() => f.conn === 'on' && f.program);
    // A JBM that does not say how it is is one that is still starting, by the rules
    if (f.program === 'jbm') await this._when(() => f.conn !== 'on' || f.view, VIEW_MS).catch(() => {});
    if (this.final || this.stopped) throw new DfuError('stopped');
    const before = f.program, action = o.action === 'update' && before === 'jbm' ? 'install' : o.action;
    const what = { file, agreed: action === 'load-ram' && !!o.agreed };
    const no = installer.why(action, what.file, what.agreed);
    if (no) return { why: no, now: this._seen() };
    this.begun = true;
    const ended = await installer.run(action, what);
    let why = this.final;
    if (!why && ended) why = ended.failed ? ended.why : { reason: 'stopped' };
    if (!why) why = await (action === 'load-ram' ? this._runs(file) : this._trial(file));
    if (!why) return { now: action === 'load-ram' ? file.program : f.program };
    return { why, now: await this._return(before, why) };
  }

  async _file(bytes) {
    const { host, o } = this, inflate = (b) => host.inflate(b);
    if (o.release) return { ...await openPackage(o.release, o.watch, o.kind ?? 'janus', bytes, { crypto: host.crypto, inflate }), needs: needsJbm(o.release) };
    const pkg = await readPackage(bytes, inflate);
    return { pkg, ...packageKind(pkg), checked: true };
  }

  /*
   * JBM has begun the program: null once it is heard, or why not. It may be another Bluetooth device now, and a watch
   * near by may run the same: this one it is by K alone. Without that, or without a session, nothing is proven
   */
  async _runs(file) {
    const { host, installer, keys } = this, { f } = installer;
    // One without a name of ours is not to be found
    if (!file.program) return null;
    const heard = () => f.conn === 'on' && f.trust === 'sealed' && !!f.version;
    if (!heard()) {
      const silent = { reason: 'ram-silent', program: file.program };
      if (!await keys.load()) return silent;
      installer.restarts(file.program, 'ram-starts', RUNS_MS);
      this.looking = true;
      host.reconnect(file.program);
      try {
        await this._when(() => this.stopped || heard(), RUNS_MS);
      } catch {
        return silent;
      }
      if (!heard()) return silent;
    }
    return answersAs(f, file) ? null : { reason: 'other-version', program: f.program, version: f.version };
  }

  // JBM has all of an install: null once the watch is up with it, or why it is not
  async _trial(file) {
    const { f } = this.installer;
    try {
      await this._when(() => f.conn === 'on' && (f.program === 'janus' ? f.version : this._idle()), TRIAL_MS);
    } catch (e) {
      return plain(e);
    }
    if (f.program !== 'janus') return watchWords(f.view.why) ?? { reason: 'failed-trials' };
    return answersAs(f, file) ? null : { reason: 'other-version', program: f.program, version: f.version };
  }

  // JBM done with what it did: at its menu, or on a screen that says what failed
  _idle() {
    const { program, view: v } = this.installer.f;
    return program === 'jbm' && !!v && ((v.screen === SCREEN.MENU && !v.checking) || FAILED.includes(v.screen));
  }

  /*
   * After what did not get to its end: the watch at JBM's menu, and JanusOS started again if that ran before. The
   * program it is in then, as it says itself; null if it does not say. The user is asked nothing for this
   */
  async _return(before, why) {
    const { installer } = this, { f } = installer;
    // A connection that the user or the watch does not want, or that is not the watch's: left as it is
    if (this.final) return this._left();
    // It runs unheard, or it does not: nothing is on its way back
    if (why.reason === 'ram-silent') return null;
    this.back = true;
    this._doing('return');
    // It may be about to restart all the same, its answer lost
    if (f.program === 'janus') await this._when(() => f.conn !== 'on', 3000).catch(() => {});
    try {
      // It restarts at most out of an error screen, then into JanusOS
      for (let started = false; ;) {
        if (f.conn !== 'on') {
          installer.restarts(f.program ?? before, 'lost', BACK_MS);
          if (!this.looking && !this.link.connected) this._reconnect();
        }
        const asked = installer.asksOnly;
        await this._when(() => f.conn === 'on' && f.program && (f.program !== 'jbm' || asked || this._idle()), BACK_MS);
        if (f.program !== 'jbm' || started || (asked && before !== 'janus')) return f.program;
        const was = installer.link;
        if (asked) {
          // Only asked so far what it is: connected to again, for it to take an answer
          installer.asksOnly = false;
          installer.restarts('jbm', 'lost', BACK_MS);
          was.disconnect();
        } else if (FAILED.includes(f.view.screen)) {
          await installer.run('reboot');
        } else if (before === 'janus' && !installer.why('start')) {
          const failed = await installer.run('start');
          if (failed && installer.link === was) return f.program;
          started = true;
        } else {
          return f.program;
        }
        await this._when(() => installer.link !== was, VIEW_MS);
      }
    } catch {
      return this._left();
    }
  }

  // Where a watch is that there is no session with: one that has shown a number is this one, by whoever looked at it
  _left() { return this.final && this.final.reason !== 'number-needed' ? programOf(this.link.name) : null; }

  // ---- the connection

  async up(e) {
    const { clock, host, installer, keys } = this;
    if (this.link) this.link.live = false;
    const l = this.link = new HostLink(host, clock, e);
    this.looking = false;
    if (this.over || this.final) return l.disconnect();
    // The first one, too, may go before the watch has said what it is
    if (!installer.expect) installer.restarts(null, 'first', FIRST_MS);
    const want = installer.expect;
    // Where nobody is asked any more, it is this watch by the key it has, or it is another one near by
    const proves = installer.asksOnly || ((this.back || (this.whole && this.o.action === 'load-ram')) && !!await keys.load());
    let open = l;
    if (proves || !ownFirmware(l.name)) {
      if (!this.begun) this._doing('connect');
      const session = this.session = new Session(l, { crypto: host.crypto, who: WHO.APP, keys,
        onNumber: (digits, seconds) => {
          want.asked = true;
          if (this.stopped) session.cancel();
          else this._say({ t: 'number', digits, seconds });
        },
        onBusy: (seconds) => this._say({ t: 'busy', seconds }) });
      try {
        if (ownFirmware(l.name)) {
          l.disconnect();
          throw new DfuError('another-watch');
        }
        // One number at most, and none only for the way back
        open = await session.open({ ask: !want.asked && !this.back, proves });
        if (!open.connected) throw new DfuError('link-gone');
      } catch (x) {
        return this._notOpen(x, session, want, proves);
      } finally {
        this.session = null;
      }
      if (!this.begun) this._doing('connect');
    }
    await installer.take(open);
    // Its answer lost, a program in RAM is connected to once more
    if (installer.asksOnly && !installer.f.version) open.disconnect();
    // JBM's screen comes when it is asked for and when it changes: lost on its way, it is asked for again
    const { f } = installer, there = () => installer.link === open && installer.remote && !f.view && !this.over;
    for (let i = 0; i < 3 && there(); i++) await this._when(() => !there(), 3000).catch(() => (there() ? installer.remote.start().catch(() => {}) : null));
    // Gone again after it said what it is, and before anything was done with it: in the same time once more
    if (this.begun || l.connected || this.looking || this.over) return undefined;
    installer.expect = want;
    return this._notOpen(new DfuError('link-gone'), {}, want);
  }

  // No session on a connection: made again if nobody was asked and there is time, or why not, for good. One that has
  // not proven itself says nothing of the watch: the next one is looked at, as long as somebody waits
  _notOpen(x, session, want, proves = false) {
    const { clock, installer } = this;
    if (this.over) return;
    if ((proves || (!session.shown && !session.cancelled && PASSING.includes(x.reason))) && installer.expect === want && clock.now() < want.until) {
      this._reconnect();
      return;
    }
    if (proves) return;
    this.final = plain(x);
    // The action under way waits for the watch: it ends too
    installer.disconnect();
    this._look();
  }

  // After the watch has restarted, or was lost. With a package half there it is JBM that comes back, whatever was to
  // come after it
  _reconnect() {
    const { f, sending, expect } = this.installer;
    if (this.over || this.final) return;
    this.looking = true;
    this.host.reconnect(sending ? f.program : expect.program ?? programOf(this.link.name));
  }

  /*
   * Done as soon as it can be: not while the watch restarts, and not at all once the package is there. JBM is sent
   * back to its menu first, then the package is given up (install.js send())
   */
  stop() {
    this.stopped = true;
    // Connecting again in the middle, it goes on to where the watch can be sent back: not past a number, though
    if (!this.begun || this.session?.shown) this.session?.cancel();
    this._changed();
  }

  // Once is() holds, at most ms from now
  _when(is, ms) {
    return new Promise((yes, no) => {
      const w = { is, yes, no };
      if (ms) w.timer = this.clock.setTimeout(() => { w.timer = null; this._done(w, () => no(new DfuError('not-back'))); }, ms);
      this.waits.push(w);
      this._look();
    });
  }

  _done(w, end) {
    this.waits.splice(this.waits.indexOf(w), 1);
    if (w.timer) this.clock.clearTimeout(w.timer);
    end();
  }

  _look() {
    const { final } = this;
    for (const w of [...this.waits]) {
      if (final) this._done(w, () => w.no(new DfuError(final.reason, final)));
      else if (this.stopped && !this.begun) this._done(w, () => w.no(new DfuError('stopped')));
      else if (w.is()) this._done(w, w.yes);
    }
  }

  // ---- how far it is

  _changed() {
    const { installer } = this, { f, sending } = installer, p = installer.progress();
    this._look();
    if (p?.step === 'package-check') this.whole = true;
    // After the call that says it can be, which goes on to the package's first bytes
    if (this.stopped && p?.stoppable) this.clock.setTimeout(() => installer.stop(), 0);
    if (!p || this.back || !SHOWN.includes(f.task)) return;
    if (p.step === 'stopping') this._doing('return');
    else if (p.step === 'into-jbm') this._doing('restart');
    else if (this.whole) this._doing(f.task === 'load-ram' ? 'start' : 'check');
    else if (sending && p.screen !== SCREEN.ERASING) this._doing('send', p.percent, p.stoppable);
    else if (sending || p.stoppable) this._doing('prepare', p.percent, p.stoppable);
  }

  _doing(what, percent = 0, stoppable = false) { this._say({ t: 'progress', what, percent, stoppable }); }

  // What was said last is not said again
  _say(event) {
    const now = JSON.stringify(event);
    if (this.over || now === this.last) return;
    this.last = now;
    this.host.say(event);
  }
}
