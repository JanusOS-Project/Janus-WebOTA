// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The way through the page: which screen there is now, and what is done next without a press. There
 * are five ways, each with its steps: the first install, an update, a repair; of a watch the page has
 * nothing for, a backup (other.js); and a program run from the watch's RAM (ram.js). The user says what they want
 * once, by the button that begins it; from there want is it, until the watch has it, and what
 * is done for it follows from the program that answers: JBM goes to the watch's own firmware, a backup and
 * JanusOS to JBM, an update to JanusOS. A JBM older than the release's is updated first, and JanusOS goes through
 * the new one; or JBM alone is looked at, and updated, where JanusOS is the newest already. A link lost, a battery
 * too low or a reload under it changes nothing of that; a reason that needs the user is a screen of its own (trouble).
 *
 * Nothing here is a browser's, and no text either: screen() gives names and values, and view.js the
 * words. What may be written, and when, is not decided here but in lib/rules.js.
 */
import { compareNumbers, numberOf } from '../lib/manifest.js';
import { plain } from '../lib/reasons.js';
import { SCREEN } from '../lib/remote.js';
import { BATTERY_MIN, FAILED, atLeast, behind, jbmOf, newer, powerWhy } from '../lib/rules.js';
import { watchWords } from '../lib/watch-words.js';
import { OTHER, WATCHES, goesByOther, watchByKey } from '../lib/watches.js';
import { NEVER, note, other } from './other.js';
import { fresh, ram } from './ram.js';

// The steps of each way: where the watch is connected to, and where it is written to; what follows a
// backup by itself; and fresh, where the watch still has its own firmware
export const WAYS = { first: { steps: 6, connect: 2, run: 4, then: 'install', fresh: true }, up: { steps: 4, connect: 0, run: 2 },
  fix: { steps: 4, connect: 1, run: 2 }, other: { steps: 5, connect: 2, run: 3, fresh: true },
  ram: { steps: 4, connect: 1, run: 2 } };
// Those in a module of their own, asked where they are not as the others
const APART = { other, ram };

// Its battery and charger: waited for, and gone on by itself
const POWER = ['charger', 'battery-low', 'battery-unknown'];
// JBM's screens on which somebody at the watch decides, or nothing can be stopped
const LEFT = [SCREEN.CHECKING, SCREEN.RESTORE_ASK, SCREEN.RESTORING, SCREEN.RESTORE_REFUSED, SCREEN.POWER_OFF];
// Those of them the page may have left there itself, putting the watch's own firmware back
const ASKED = [SCREEN.RESTORE_ASK, SCREEN.RESTORE_REFUSED];
// Actions of a word or two to the watch, which it does alone. Every other one sends something or reads it
const SHORT = ['to-menu', 'reboot', 'start'];
// Restarts that were asked for, by what is waited for (install.js expect.what)
const RESTARTS = ['jbm-first', 'into-jbm', 'jbm-restarts', 'jbm-starts', 'janus-starts', 'janus-trial', 'stock-starts'];

const BEAT_MS = 500;
// JBM sends its screen as it is asked and at each change; asked again if none came
const VIEW_MS = 10000;
// On a screen nobody asked for, as one left over from a page before
const STRAY_MS = 5000;
// After an answer the watch did not take, or one about its battery
const PAUSE_MS = 3000;
// For a link to go that is let go, or whose watch restarts
const LEAVE_MS = 15000;
// From the last byte sent to the restart: the watch's own checks
const CHECKS_MS = 120000;
const LOST_MAX = 5, ROUNDS = 4;
// A link gone this long is likelier to come back by the user's hand
const GONE_MS = 60000;
// A restart from which JBM may come up as another device: longer than the restart takes, its update's trial with it
const MOVED_MS = 30000;
// For JBM's update to be through its trial, where there is no JanusOS that it starts then
const TRIED_MS = 10000;

// Where the percent of an install stands as each of its parts ends
const READY = { first: 12, up: 10, fix: 0 }, SENT = 82, CHECKED = 92;
// Seconds, as far as nothing is measured yet
const TAKES = { helper: 20, renewal: 60, install: 185 };
/*
 * A backup is every page of the chip, the empty ones as long on the air as the others: a page each
 * connection interval of 15 ms, and what it takes to ask for the next block. That is the radio at its
 * best, 34 minutes for 2048 blocks; at half the speed it is more than an hour, so what is said is measured as
 * soon as it can be. The bytes are the pages' data
 */
const BACKUP = { chip: 2048 * 64 * 2048, perByte: 0.0156 / 2048 };

export class Flow {
  /**
   * @param o  clock, installer, connector, files (files.js); onChange(); memory, { get(), set(value) },
   *           which outlives a reload; place(name), asked within a press for where a backup goes: a
   *           promise of { open(), a promise of run()'s sink and keep }, null if the user did not say
   */
  constructor(o) {
    Object.assign(this, { clock: o.clock, installer: o.installer, connector: o.connector, files: o.files, memory: o.memory,
      place: o.place, onChange: o.onChange ?? (() => {}), supported: o.supported ?? true });
    this.f = o.installer.f;
    this.manifest = null;
    this.own = { file: null, why: null };
    // What memory was last given: nothing yet, resume() is to read it first
    this.saved = 'null';
    this.leaving = null;
    this._reset();
    // Which watches there is a package for is said before anybody presses
    if (this.supported) this._list();
    this._beat();
  }

  _reset() {
    this.way = null;
    // What was begun before is not this one's any more, however it ends
    this.trip = {};
    // The user has ticked that they know what cannot be undone, and then went on; they see JBM's menu;
    // they picked the watch since the page was loaded
    this.ticked = false;
    this.agreed = false;
    this.seen = false;
    this.pressed = false;
    // The program for the watch's RAM, not the file that is installed in place of a release's
    this.load = fresh();
    // 'helper', 'backup', 'install', 'renew' (JBM alone: what it is, and its update), 'restore' or 'ram', and what comes
    // after a backup that is stopped
    this.want = null;
    this.next = null;
    // JBM was sent, its own update, JanusOS, each taken: when, over which link; whether the updated JBM was met since
    // (renewal.met), and JanusOS (renewal.back); the end of the way; and the last action every packet went of
    this.sent = null;
    this.renewal = null;
    // The user's own file of JBM that was sent, as its update: it is no news any more that the watch has it
    this.used = null;
    // JBM's update is one that JanusOS needs (due), or it is not to be: the user goes on with the one there is (stays).
    // Its version as it was read in it, once that is no trial any more
    this.due = false;
    this.stays = false;
    this.looked = null;
    // It was JBM alone, before the page was loaded again
    this.renews = false;
    this.finished = null;
    this.whole = null;
    this.done = null;
    // The backup is all there; and what is known of a watch the page is to be told of (other.js note())
    this.kept = false;
    this.told = {};
    // The backup stopped by the user, who says what comes next. The watch's own firmware on its way back,
    // { look }: the user is asked whether they see it; and why it did not come back
    this.halted = false;
    this.restoring = null;
    this.stuck = null;
    // It goes back so that the right boot manager can come: what follows is the first install, from its beginning
    this.installs = false;
    // Screens on top of the way's own
    this.aside = null;
    this.trouble = null;
    this.wait = null;
    this.pick = null;
    this.notice = null;
    // The link: the one seen last, since when, whether there was one the way needs
    this.link = null;
    this.number = null;
    this.met = false;
    this.arrived = null;
    this.hint = this.f?.hint ?? null;
    this.view = { seq: -1, at: 0, screen: null };
    this.asked = 0;
    this.anew = 0;
    this.rounds = 0;
    this.fails = 0;
    this.notBefore = 0;
    this.refreshed = false;
    // The action under way
    this.action = null;
    this.begun = 0;
    this.firstAt = 0;
    this.blocks = null;
    this.top = 0;
    this.where = null;
  }

  now() { return this.clock.now(); }

  // What is done otherwise on the way of a watch the page has nothing for
  get other() { return this.way === 'other' ? other : null; }

  get apart() { return APART[this.way] ?? null; }

  _beat() {
    this.tick();
    this.clock.setTimeout(() => this._beat(), BEAT_MS);
  }

  // ---- what the user presses

  // After a reload: the version they chose, the way they were on, and the watch looked for without a question
  resume() {
    const m = this.memory.get();
    this.files.version = m?.version ?? null;
    if (!m?.way || !WAYS[m.way]) return;
    Object.assign(this, { way: m.way, seen: !!m.seen });
    if (m.sent) this.sent = { at: 0, link: null };
    this.renews = !!m.renews;
    if (this.other) Object.assign(this, { kept: !!m.kept, told: m.told ?? {}, stuck: m.stuck ?? null, restoring: m.restoring ? { look: true } : null, installs: !!m.installs });
    this._offer();
    // On its own firmware, the user sees it sooner
    if (!this.restoring) this.connector.afterReload();
    this.tick();
  }

  press(name, ...values) {
    const fn = this[`press_${name}`], p = fn ? fn.apply(this, values) : this.apart?.press[name]?.(this, ...values);
    this.tick();
    return p;
  }

  press_model(key) {
    if (key !== OTHER.key && !WATCHES.some((w) => w.key === key)) return;
    // Chosen for a watch: another one may not have it, nor want it
    if (key !== this.f.watch) this.files.version = null;
    this.installer.pick(key);
    // For a watch not known here there is JBM alone, and not every one
    if (key === OTHER.key && this.files.own && (this.files.own.kind !== 'stock' || watchByKey(this.files.own.model)?.jbm !== OTHER.jbm)) this._drop();
  }

  // Which JanusOS it is to be, as long as nothing was begun with another
  press_version(version) {
    if (this.want || this.f.task || !this.files.versions(this.f.watch)?.some((r) => r.version === version)) return;
    this.files.version = version;
    if (this.way) this._offer();
  }

  // A program for the RAM is for the watch that is there, whichever is picked
  press_way(way) {
    if (way !== 'ram' && (way === 'other') !== (this.f.watch === OTHER.key)) return;
    this._reset();
    this.way = way;
    this._offer();
  }

  // Back to the start, unless something would be cut short by it. The browser's own back is this press too
  press_start() {
    if (!this.running()) this._home();
  }

  // Whatever is connected is let go; a number the watch shows, as by press_cancel()
  _home() {
    this._reset();
    this._leave();
    this.connector.disconnect();
  }

  press_agree(yes) { this.ticked = !!yes; }

  // Agreed: a watch that is connected already is looked at anew
  press_go() {
    if (!this.ticked) return;
    this.agreed = true;
    this.arrived = null;
  }

  press_nostart() { this.press_way('fix'); }

  press_seen() { this.seen = true; }

  press_notfound() { this.aside = 'notfound'; }

  press_look() { this.aside = null; }

  // The browser's chooser, which wants a press just before it
  async press_choose() {
    this.aside = null;
    this.trouble = null;
    this.notice = null;
    this.pressed = true;
    this.anew = 0;
    this.rounds = 0;
    this.fails = 0;
    this.apart?.picks?.(this);
    const { trip, f: { hint } } = this;
    try {
      await this.connector.connect();
    } catch {
      // A reason the user can do something about is the new hint's (_hinted())
      if (this.trip === trip && (!this.f.hint || this.f.hint === hint)) this.notice = 'connect-failed';
    }
    this.tick();
  }

  // Not the number they see, or no time now
  press_cancel() {
    this._leave();
    this.connector.disconnect();
  }

  press_install() {
    this.want = 'install';
    this.fails = 0;
  }

  // JBM alone: gone into to see which it is, updated if there is a newer one, and JanusOS started again
  press_renew() {
    this.want = 'renew';
    this.fails = 0;
  }

  // Its update did not take, and the JBM there is does for this JanusOS: that alone, then
  press_onward() {
    if (!this.trouble?.onward) return;
    Object.assign(this, { trouble: null, renewal: null, stays: true, want: 'install', fails: 0 });
  }

  async press_backup() {
    const { trip } = this;
    const where = await this.place(this.f.watch).catch(() => null);
    if (!where || this.trip !== trip || this.want) return;
    this.where = where;
    this.want = 'backup';
    this.fails = 0;
    this.trouble = null;
    this.halted = false;
    this.tick();
  }

  press_skipbackup() {
    const { then } = WAYS[this.way];
    this.trouble = null;
    this.fails = 0;
    if (this.f.task === 'backup') this.next = then;
    else this.want = then;
  }

  // A known watch with a flash chip JBM only reads, or with a partition table there cannot be: backed up for us
  press_chip() {
    Object.assign(this, { way: 'other', want: null, trouble: null });
    return this.press_backup();
  }

  // The watch's own firmware back, with a backup or without; or for the right boot manager to come after it
  press_putback() {
    const { f } = this;
    if (f.task === 'backup') return undefined;
    Object.assign(this, { way: 'other', installs: this.installs || (!this.apart && this._foreign()), want: 'restore', stuck: null, trouble: null, halted: false, fails: 0 });
    if (f.conn === 'off') return this.press_choose();
    // From where something failed there is only the restart, and then this
    return f.program === 'jbm' && FAILED.includes(f.view?.screen) ? this._run('reboot') : undefined;
  }

  // After a trouble: the same again
  press_again() {
    const { trouble: t, f } = this;
    this.trouble = null;
    this.renewal = null;
    this.looked = null;
    if (t?.why?.reason === 'jbm-stayed') this.stays = false;
    this.fails = 0;
    this.anew = 0;
    this.refreshed = false;
    if (t?.want) this.want = t.want;
    if (!this.manifest) this._offer();
    if (f.conn === 'off') return this.press_choose();
    if (f.program === 'jbm' && FAILED.includes(f.view?.screen)) this._run('reboot');
  }

  // The watch is the other model
  press_swap() {
    const known = this.f.bad?.find((b) => b.model)?.model;
    this.press_model(known);
    if (this.other) this._change('first');
  }

  // The watch is none of those known here
  press_unknown() {
    this.press_model(OTHER.key);
    this._change('other');
  }

  // Between a known watch and another: what they agreed to and pressed for was something else
  _change(way) {
    Object.assign(this, { way, ticked: false, agreed: false, pressed: false, want: null, sent: null, renewal: null, trouble: null, arrived: null, installs: false });
    this._offer();
  }

  // Its own firmware is back, by the watch's word or theirs: the end, or the first install, which they have not agreed to yet
  _returned() {
    const { f } = this, there = f.conn === 'on' && f.program === 'stock';
    if (!this.installs) return this._end();
    this.press_way('first');
    this.pressed = there;
    if (there) return undefined;
    this._leave();
    return this.connector.disconnect();
  }

  press_other() {
    this.want = null;
    this.sent = null;
    this.renewal = null;
    this._leave();
    this.connector.disconnect();
  }

  // Too little battery, and no time for it: a JanusOS that starts is started
  async press_later() {
    const { trip } = this;
    this.want = null;
    if (this.installer.why('start') === null) await this.installer.run('start').catch(() => {});
    if (this.trip === trip) this._home();
  }

  // A package of the user's own, in place of the release's; of the name it has on their device
  async press_file(bytes, name = null) {
    this._drop();
    if (!bytes) return;
    const only = this.f.watch === OTHER.key;
    try {
      this.own.file = await this.files.take(bytes, only ? 'stock' : null, only ? OTHER.jbm : null);
      if (!only && this.own.file.model !== this.f.watch) this.press_model(this.own.file.model);
    } catch (e) {
      this.own.why = plain(e);
      // Not one to be installed: it may go the other way as it is
      if (this.own.why.kind === 'ram') Object.assign(this.own, { bytes, name });
    }
    this.onChange();
  }

  // The file they picked to be installed is a program for the RAM
  press_toram() {
    const { bytes, name } = this.own;
    if (!bytes) return undefined;
    this._drop();
    this.press_way('ram');
    return this.press('program', bytes, name);
  }

  _drop() {
    this.own = { file: null, why: null };
    this.files.drop();
  }

  // ---- what goes on by itself

  // To be called at each change; the beat does it too, for what only time changes
  tick() {
    const { f, installer } = this;
    if (installer.link !== this.link) {
      this.link = installer.link;
      this.since = this.now();
      this.asked = 0;
    }
    // A backup not wanted any more is stopped as soon as it can be
    if ((this.next || this.halted) && f.task === 'backup') installer.stop();
    const p = this.action && installer.progress();
    if (p?.total && p.done >= p.total) this.whole = this.action;
    if (f.view && f.view.seq !== this.view.seq) this.view = { seq: f.view.seq, at: this.now(), screen: f.view.screen };
    // The list came only after they had begun
    if (this.way && f.conn === 'off' && !this.met && this._none()) this._reset();
    if (this.way && !this.done) {
      if (f.conn !== 'on') this._off();
      else if (this.leaving?.link === this.link && this.now() < this.leaving.until) { /* nothing more over it */ }
      else if (!this._ready()) this._slow();
      else this._on();
    }
    this._remember();
    this.onChange();
  }

  _remember() {
    const { kept, told, stuck, restoring, installs, files: { version } } = this, wants = this._wants();
    const way = this.way && !this.done && { way: this.way, seen: this.seen, sent: !!this.sent, ...((wants ? wants === 'renew' : this.renews) && { renews: true }), ...(this.other && { kept, told, stuck, restoring: !!restoring, ...(installs && { installs }) }) };
    const m = way || version ? { ...way, ...(version && { version }) } : null, s = JSON.stringify(m);
    if (s === this.saved) return;
    this.saved = s;
    this.memory.set(m);
  }

  // What the release has, or the user's own file; and JanusOS's package on its way already
  _offer() {
    this._list();
    if (this.f.watch !== OTHER.key && this.way !== 'ram') this.files.file(this.f.watch, 'janus').catch(() => {});
  }

  /*
   * The watch whose packages are used, the one picked. For one not known here it is JBM alone, from the first there is
   * one of the right kind for (watches.js jbm), which is the same in each of theirs; undefined while the release's list
   * is not here
   */
  _from() {
    if (this.f.watch !== OTHER.key) return this.f.watch;
    return this.files.own?.model ?? (this.manifest ? this._watches().find((k) => watchByKey(k).jbm === OTHER.jbm) ?? null : undefined);
  }

  _list() {
    this.missing = null;
    this.files.manifest().then((m) => {
      this.manifest = m;
      this.installer.released(this._watches());
    }, (e) => { this.missing = plain(e); }).then(() => this.tick());
  }

  // The watches the release is for; all of them as long as its list is not here
  _watches() {
    return WATCHES.map((w) => w.key).filter((k) => !this.manifest || (this.files.release(k, 'stock') && this.files.release(k, 'janus')));
  }

  // Nothing to be had for the watch picked, by the release or as the user's own file
  _none() { return this.f.watch !== OTHER.key && this.way !== 'ram' && !this._watches().includes(this.f.watch) && this.files.own?.model !== this.f.watch; }

  // What speaks against the watch picked. One that is not known says so itself: on that way it is no news. Nor is
  // any of it on the way of a program for RAM, whose file is held against the watch that is there (rules.js)
  _bad() { return this.way === 'ram' ? [] : (this.f.bad ?? []).filter((b) => !this.other || b.reason.endsWith('-other')); }

  /*
   * A partition table there cannot be. The rules let nothing be written to such a watch (rules.js), so it is said as soon
   * as it is there, and not after what the user would read and press for it. A backup can be had of it, by a press
   */
  _strange() {
    return !!this.f.strangeTable && this.way !== 'ram' && !this.action && this.want !== 'backup' && !this._bad().some((b) => b.reason.endsWith('-other'));
  }

  /*
   * It is the watch picked, and the boot manager on it is for other watches: dark, and good for the way back alone. Where
   * this page has just sent one, that is the right one, and does not know the watch for another reason (_chip())
   */
  _foreign() {
    const { f } = this;
    return f.program === 'jbm' && !this.sent && !this._none() && !!f.bad?.some((b) => b.reason === 'jbm-foreign');
  }

  /*
   * A watch that may be the one picked, but JBM only reads its flash: a chip it has not met. It does not tell the
   * model then either. Its own firmware is still there
   */
  _chip() {
    const { f, trouble: t } = this;
    if (this.apart || this.over || f.program !== 'jbm' || this._bad().some((b) => b.reason.endsWith('-other'))) return false;
    return t ? t.why?.reason === 'flash-unknown' : f.view.backupOnly || (!!this.sent && this._bad().some((b) => b.reason === 'jbm-foreign'));
  }

  // It has said all that the page goes by: what it is, which watch, and JBM its screen
  _ready() {
    const { f } = this;
    return !!f.program && (f.program === 'stock' || !!f.model || !!f.bad?.length) && (f.program !== 'jbm' || !!f.view);
  }

  // Connected, and it has not: JBM asked for its screen again, then over a new link
  _slow() {
    const { f } = this, ms = this.now() - this.since;
    // Asked, and no answer: it says so with the program, taken from its name then
    if (f.program && !f.model) return this._anew();
    if (f.program === 'jbm') {
      if (ms < VIEW_MS * (this.asked + 1)) return;
      if (this.asked++ < 2) this.installer.remote?.start().catch(() => {});
      else this._anew();
    } else if (ms > 3 * VIEW_MS) {
      this._anew();
    }
  }

  // Let go, and connected again by _off(); K is kept, so nobody is asked
  _anew() {
    if (this.f.task) return;
    this.pick = null;
    const again = this.anew++ < 2;
    this._leave(again);
    if (!again) this._fail({ reason: 'no-answer' });
    this.installer.disconnect();
  }

  // The link there is about to go: connected again by itself or not
  _leave(again = false) {
    this.leaving = { link: this.installer.link, until: this.now() + LEAVE_MS };
    this.met = again;
  }

  _off() {
    const { f } = this, h = f.hint;
    if (this.apart?.off(this)) {
      this.hint = h;
      return;
    }
    if (h && h !== this.hint) {
      this.hint = h;
      this._hinted(h);
    }
    if (!this.trouble && !this.pick && this._moved()) this.pick = 'jbm';
    if (f.conn !== 'off' || this.trouble || !this.met || this.pick || this.apart?.begins?.(this)) return;
    // The user has the watch's own firmware put back: nothing of ours is on it any more
    if (this.view.screen === SCREEN.RESTORING && !this.want) return this._home();
    // On its own firmware nothing of ours is under way that is worth going on with: picked again
    if (f.program === 'stock') {
      if (this.sent) this.pick = 'jbm';
      else this._again();
      return;
    }
    if (this.rounds++ < ROUNDS) this.connector.retry();
    else this.pick = this.finished ? 'janus' : f.program ?? 'jbm';
  }

  /*
   * JBM is not back where it was, after a restart or with all of its update gone out. A program from before the session
   * says nothing of a second address, and JBM comes up there after one, or once it is the updated one: the user picks
   * it, and until they do it is looked for where it was
   */
  _moved() {
    const { f } = this;
    return ['install', 'renew'].includes(this.want) && f.trust === 'plain' && !this.finished && this.now() - this.since >= MOVED_MS &&
      (RESTARTS.includes(f.again) || this.whole === 'self-update');
  }

  // The link to the watch's own firmware lost: at its beginning again, with a word on it
  _again() {
    this.met = false;
    if (this.want === 'helper') this.notice = 'lost-helper';
    this.want = null;
  }

  // Why the link is not there, once: what the user has to do about it
  _hinted(h) {
    switch (h.reason) {
    case 'pick-again':
      this.pick = h.program;
      // Lost on the way: it may as well be what it was, and what is not in the list says which
      if (this.f.program === 'stock' && !this.sent) {
        this.pick = null;
        this._again();
      }
      break;
    case 'not-back':
      // Expected as what it was, it is looked for some more (_off()); as another program, the user looks
      if (!this.met || this.sent?.link || this.finished) this.pick = h.program;
      break;
    case 'number-refused': case 'number-nobody':
      this.met = false;
      this.trouble = { page: 'refused', why: h };
      break;
    case 'watch-busy':
      this.met = false;
      this.trouble = { page: 'wait', why: h, until: this.now() + h.seconds * 1000 };
      break;
    case 'number-needed':
      this.met = false;
      this.notice = 'number-needed';
      break;
    case 'stopped':
      this.met = false;
      break;
    case 'in-between': case 'session-version':
      this.met = false;
      this._fail(h);
      break;
    default:
      this.met = false;
      this.notice = 'connect-failed';
    }
    // Nothing more comes of itself after what was sent
    if (this.sent) {
      this.sent.link = null;
      if (this.want === 'helper') this.want = null;
    }
  }

  // It said what it is
  _on() {
    const { f } = this;
    this.met = true;
    this.pick = null;
    this.notice = null;
    if (this.arrived !== this.link) {
      this.arrived = this.link;
      note(this);
      if (this.renewal && f.program === 'janus') this.renewal.back = true;
      if (this.renewal?.back && f.program === 'jbm' && !this._late()) this._met();
      // It may be JBM's update that is needed first, and the watch does not wait for a slow network
      if (this.way && !this.apart && (f.trust === 'plain' || (f.program === 'janus' ? this._helper()?.is === 'newer' : this._late()))) this.files.file(f.watch, 'jbm').catch(() => {});
      if (!this._strange()) {
        this._arrive();
        const no = this._misplaced();
        if (no) this._fail(no);
      }
    }
    if (this._strange() && !this.trouble) {
      this.want = null;
      return this._fail({ reason: 'table-unknown', version: f.version });
    }
    if (this._bad().length) return;
    // What is new cannot be said without the release's list
    if (this.way === 'up' && !this.want && !this._offered() && this.missing) return this._fail(this.missing);
    this._drive();
  }

  // The watch's own firmware is gone, or nobody can say that it is not
  get over() { return !!(this.f.takenOver || this.f.strangeTable || this.f.view?.takenOver); }

  /*
   * Why the user's own file of a boot manager cannot be used on the watch that is there, null if it can or there is none:
   * it is said then, and not left aside in silence. There are two packages of it, one that the watch's own firmware takes and
   * one that JBM takes, and nothing makes the one of the other. Only a newer one is sent
   */
  _misplaced() {
    const { f, way, files: { own } } = this, has = jbmOf(f);
    if (own?.program !== 'jbm' || this.apart || this.done || this.trouble || this._bad().length || this._none() || f.view?.backupOnly) return null;
    if (f.program === 'stock') return own.kind === 'jbm' ? { reason: 'package-kind', kind: 'jbm' } : null;
    // The one that the way began with, whether it was sent now or is there from before
    if (own.kind === 'stock' && way === 'first' && (this.sent || has === own.version)) return null;
    if (!this.over && f.program === 'jbm') return { reason: 'not-taken-over' };
    if (own.kind === 'stock') return { reason: 'package-kind', kind: 'stock' };
    return !has || behind(f) || this.used === own || newer(own.version, has) ? null : { reason: 'jbm-newest', version: `Janus Boot Manager ${has}`, offered: own.version };
  }

  // The user's own file of JBM's update, or null
  _ownHelper() {
    const { own } = this.files;
    return own?.kind === 'jbm' ? own : null;
  }

  /*
   * The boot manager that there is for a watch with JanusOS on it, the user's own file or the release's: null where there
   * is none that is no pre-release, or beside a JanusOS of the user's own, which brings none along
   */
  _newest() {
    const own = this._ownHelper();
    if (own) return { version: own.version, own: true };
    const r = this._own() ? null : this.files.release(this.f.watch, 'jbm');
    return r && !r.pre ? r : null;
  }

  /*
   * The lowest version of JBM that will do for what is wanted, null for any: what JanusOS needs; and the newest, as
   * JBM is updated along, unless there is no JanusOS yet that this would come before, or the user goes on without it
   */
  _least() {
    const { f, want, stays } = this, along = stays || (f.program === 'jbm' && !f.view?.installed && !this._ownHelper()) ? null : this._newest()?.version ?? null;
    const needs = want === 'renew' ? null : this.files.needs(f.watch);
    return !needs || newer(along, needs) ? along ?? needs : needs;
  }

  /*
   * Whether the JBM that answers is to be updated before anything else. One that does not say its version is held against
   * nothing here; what JanusOS needs, the rules hold against it
   */
  _late() {
    const { f } = this, least = this._least(), has = jbmOf(f);
    return behind(f) || (f.program === 'jbm' && !!f.takenOver && !!least && !!has && !atLeast(has, least));
  }

  // The updated JBM is there, and no trial any more
  _met() {
    this.renewal.met = true;
    this.looked = jbmOf(this.f);
  }

  // What there is to say of the boot manager beside JanusOS: { has, version, changes, is }, the watch's version, null where
  // nobody says it, the newest, and whether that is 'newer', or the watch's is the 'newest', or it is 'unknown'
  _helper() {
    const r = this._newest(), has = jbmOf(this.f);
    return r && { has, version: r.version, changes: r.changes, ...(r.own && { own: true }), is: !has ? 'unknown' : newer(r.version, has) ? 'newer' : 'newest' };
  }

  // A link that is new: where on the way this is, and which way
  _arrive() {
    const { f } = this;
    if (this.apart) return this.apart.arrive(this);
    if (this.finished) {
      if (f.program === 'janus') return this._end();
      this.finished = null;
      this._fail(watchWords(f.view?.why) ?? { reason: 'failed-trials' });
      return;
    }
    if (f.program === 'stock') {
      this.way = 'first';
      this.sent = null;
      this.want = this.agreed ? 'helper' : null;
    } else if (f.program === 'janus') {
      if (this.want === 'install') {
        // All of it had gone, and only the watch's word for it was lost with the link
        if (['install', 'update'].includes(this.whole) && this._has() === this._offered()?.version) this._end();
        // Else an update that was cut short is begun again
        return;
      }
      if (this.want === 'renew') return;
      this.renews = false;
      this.way = 'up';
      this.want = null;
    } else {
      if (this.sent) this.sent.link = null;
      if (this.want === 'helper') this.want = null;
      if (f.task || this.want) return;
      if (!this.over) {
        this.way = 'first';
        return;
      }
      // JanusOS is whole: only JBM was looked at as the page was loaded again
      if (this.renews && f.view.canBoot) {
        this.trouble = { page: 'failed', why: { reason: 'stopped' }, want: 'renew' };
        return;
      }
      if (this.way === 'up') this.way = 'fix';
      // Without a press since the page was loaded nothing is written
      if (this.pressed) this.want = 'install';
      else this.trouble = { page: 'failed', why: { reason: 'not-installed' }, want: 'install' };
    }
  }

  _end() {
    const { f, renewal } = this;
    // JanusOS is there; and by its word the boot manager is not the one that JanusOS went through
    if (renewal && this._helper()?.is === 'newer') {
      Object.assign(this, { finished: null, want: 'renew' });
      return this._stayed();
    }
    // The boot manager as it was read in it, or as JanusOS says it
    this.done = { version: f.version, helper: (renewal || this.want === 'renew') && (this.looked ?? f.jbm), renewed: !!renewal, alone: this.want === 'renew' };
    this.finished = null;
    this.want = null;
    // Free for the phone
    this.connector.disconnect();
  }

  // The next action for what is wanted, once it can be done
  _drive() {
    const { f, installer } = this;
    if (f.task || this.action || this.trouble) return;
    if (this.sent && this.sent.link === this.link) {
      if (this.now() - this.sent.at > CHECKS_MS) {
        this.sent = null;
        this._fail({ reason: 'not-back' });
      }
      return;
    }
    if (this.finished || (this.renewal && this.renewal.link === this.link)) return this._checked();
    if (!this.want) {
      // The page's answer to one of these did not get there, or the watch's word that its backup is over not here:
      // nobody else takes the watch off it
      if (((this.stuck && ASKED.includes(f.view?.screen)) || (this.other && f.view?.screen === SCREEN.BACKING_UP)) && this.now() - this.view.at > STRAY_MS) this._run('to-menu');
      return;
    }
    const helped = !this.apart && ['install', 'renew'].includes(this.want), first = helped && this._late();
    // Updated, and the one from before is there again, as it says itself or JanusOS does: said, and sent once more only by
    // a press. So is one that is not wanted, and has to be all the same
    if (first ? this.renewal || this.stays : helped && this.renewal && f.program === 'janus' && this._helper()?.is === 'newer') return this._stayed();
    // The new one: it may still be tried, and starts JanusOS by itself after that. Anything begun with it now would end with that
    if (helped && f.program === 'jbm' && this.renewal && !this.renewal.met) {
      if (this.now() - this.since < (f.view.canBoot ? MOVED_MS : TRIED_MS)) return;
      this._met();
    }
    // Their file is newer than the one there, and still too old for this JanusOS
    const mine = first && this._ownHelper(), needs = this.want === 'renew' ? null : this.files.needs(f.watch);
    if (mine && needs && !atLeast(mine.version, needs)) return this._fail({ reason: 'jbm-behind', version: mine.version, needs });
    const action = this.apart ? this.apart.action(this) : this.want === 'backup' ? 'backup' : first ? 'self-update' : this.want === 'renew' ? this._renew() :
      { stock: 'send-jbm', jbm: 'install', janus: 'update' }[f.program];
    if (!action) return;
    const kind = { 'send-jbm': 'stock', 'self-update': 'jbm', install: 'janus', update: 'janus' }[action];
    let file = kind ? this._file(kind) : this.apart?.file?.(this);
    if (kind && !file) return;
    // JanusOS goes into JBM for it, which is asked there whether it is new enough before anything is sent (rules.js)
    if (action === 'update') file = { ...file, needs: this._least() };
    if (action === 'self-update') {
      this.due = behind(f) || !atLeast(jbmOf(f), this.files.needs(f.watch) ?? '0.0.0');
      // What was read in it before its menu came, is of the one that goes now
      this.looked = null;
      this.used = this._ownHelper();
    }
    // A backup writes nothing, but JBM begins it only as it begins an install; not on a watch it does not know
    const why = installer.why(action, file ?? undefined, this.agreed) ?? (action === 'backup' && !this.other ? powerWhy(f.view) : null);
    if (why) return this._cannot(why);
    if (this.now() < this.notBefore) return;
    this.wait = null;
    this._run(action, file);
  }

  /*
   * The next step for JBM alone, once it needs no update or JanusOS answers; null where there is none now. JanusOS says
   * which JBM it is, or that is gone into, before its update and once more after it
   */
  _renew() {
    const { f } = this, has = jbmOf(f);
    if (f.program === 'janus') {
      // Gone into once: what it says of itself is so
      if (!this.looked && (!has || this._helper()?.is === 'newer')) return 'to-jbm';
      this._end();
      return null;
    }
    if (f.program !== 'jbm') return null;
    // Nobody can say whether there is a newer one without the list
    if (!this.manifest || !has) {
      if (this.manifest || this.missing) this._fail(this.manifest ? { reason: 'jbm-unknown', version: f.version } : this.missing);
      return null;
    }
    this.looked = has;
    return 'start';
  }

  // JBM is the one from before after its update. Whether JanusOS can go through it all the same: onward
  _stayed() {
    const { f, want, stays } = this, has = jbmOf(f), needs = this.files.needs(f.watch);
    this._fail({ reason: 'jbm-stayed', version: f.program === 'jbm' ? f.version : `Janus Boot Manager ${has}` });
    this.trouble.onward = want === 'install' && !stays && f.trust === 'sealed' && (!needs || atLeast(has, needs));
  }

  // JanusOS, or JBM's update, is all there: JBM reads it back and starts it; or says what is wrong with it
  _checked() {
    const { f } = this, x = this.finished ?? this.renewal, v = f.view;
    const said = f.program === 'jbm' && v && v.seq > x.seq && (v.screen === SCREEN.MENU || FAILED.includes(v.screen));
    if (!said && this.now() - x.at <= CHECKS_MS) return;
    this.finished = null;
    this.renewal = null;
    this._fail(said ? watchWords(v.why) ?? { reason: 'came-broken' } : { reason: 'not-back' });
  }

  // The package of a kind; null until it is here
  _file(kind) {
    const model = this._from(), key = `${model} ${kind} ${this.files.version}`;
    if (model === undefined) {
      if (this.missing) this._fail(this.missing);
      return null;
    }
    if (this.had?.key === key && this.had.own === this.files.own) return this.had.file;
    if (this.getting !== key) {
      this.getting = key;
      const { own } = this.files;
      this.files.file(model, kind).then((file) => { this.had = { key, file, own }; }, (e) => { if (this.want) this._fail(plain(e)); })
        .then(() => { this.getting = null; this.tick(); });
    }
    return null;
  }

  // What an action waits for, or what only the user can do about it
  _cannot(why) {
    const { f } = this, v = f.view;
    if (POWER.includes(why.reason)) {
      this.wait = why;
      return;
    }
    this.wait = null;
    switch (why.reason) {
    case 'jbm-starting': case 'checking': case 'busy': case 'not-connected': return;
    case 'not-agreed':
      this.want = null;
      this.agreed = false;
      return;
    case 'model-missing':
      // Whether one with a boot manager of its own may go by another is known with the list alone (watches.js goesByOther)
      if (!this.other || f.released) this._anew();
      else if (this.missing) this._fail(this.missing);
      return;
    case 'not-at-menu':
      if (FAILED.includes(v.screen)) this._fail(watchWords(v.why) ?? { reason: 'screen-other', screen: v.screen });
      else if ((!LEFT.includes(v.screen) || (this.want === 'restore' && ASKED.includes(v.screen))) && this.now() - this.view.at > STRAY_MS) this._run('to-menu');
      return;
    default:
      this._fail(why);
      // JBM was all that was wanted, and there is no JanusOS that it starts: that one is put right
      if (this.want === 'renew' && ['failed-trials', 'not-installed'].includes(why.reason)) {
        this.way = 'fix';
        this.trouble.want = 'install';
      }
    }
  }

  // Returns what it came to, as Installer's run() has it; null if they have left meanwhile
  async _run(action, file, o) {
    const { installer, link, trip } = this;
    this.action = action;
    this.begun = this.now();
    this.firstAt = 0;
    this.blocks = null;
    if (action !== 'to-menu' && action !== 'reboot') {
      this.top = 0;
      this.whole = null;
    }
    let end;
    try {
      const to = action === 'backup' ? await this.where.open() : {};
      if (this.trip !== trip) return null;
      end = await installer.run(action, { file, agreed: this.agreed, ...to, ...o });
    } catch (e) {
      end = { name: action, failed: true, why: plain(e), lost: false };
    }
    if (this.trip !== trip) return null;
    this.action = null;
    this._ended(action, end, link);
    this.tick();
    return end;
  }

  _ended(action, end, link) {
    const { installer } = this;
    if (!end) {
      this.fails = 0;
      this.refreshed = false;
      if (action === 'send-jbm') this.sent = { at: this.now(), link };
      if (action === 'self-update') this.renewal = { at: this.now(), link, seq: this.f.view?.seq ?? -1, met: false };
      // Over the link the package went: an update has another by now than the one it began on
      if (action === 'install' || action === 'update') this.finished = { at: this.now(), link: installer.link, seq: this.f.view?.seq ?? -1 };
      if (action === 'backup') Object.assign(this, { kept: true, want: WAYS[this.way].then ?? null });
      if (action === 'restore') Object.assign(this, { restoring: {}, want: null });
      if (action === 'load-ram') ram.ended(this);
      // The screen it was asked on, or JanusOS, is there until the link goes
      if (['reboot', 'to-jbm', 'start'].includes(action)) this._leave(true);
      return;
    }
    if (!end.failed || (action === 'backup' && (this.next || this.halted))) {
      this.want = this.next;
      this.next = null;
      return;
    }
    const { why } = end;
    // From JanusOS, which could not say so: its JBM has to be updated first (_drive())
    if (action === 'update' && why?.reason === 'jbm-behind') return;
    // All of it had gone, and only the watch's word for it was lost with the link: whether it took, the next JBM says
    if (action === 'self-update' && end.lost && this.whole === action) this.renewal = { at: this.now(), link, seq: -1, met: false };
    if (end.lost || (why?.reason === 'not-back' && this.f.conn !== 'on')) {
      if (++this.fails > LOST_MAX) this._fail(why);
      return;
    }
    if (why?.reason === 'model-missing') return this._anew();
    if (POWER.includes(why?.reason)) {
      this.wait = why;
      this.notBefore = this.now() + PAUSE_MS;
      return;
    }
    // The watch had moved on from the screen the page answered: seen again, then once more
    if (why?.reason === 'button-refused' && !this.refreshed) {
      this.refreshed = true;
      this.notBefore = this.now() + PAUSE_MS;
      installer.remote?.start().catch(() => {});
      return;
    }
    this._fail(why);
  }

  _fail(why) {
    if (this.apart?.fails(this, why)) return;
    this.trouble = { page: 'failed', why: why ?? { reason: 'link-failed' }, want: this.want };
  }

  /*
   * Something is on its way to the watch or from it now, and would be cut short: nobody leaves it by the page's
   * own means. A restart that belongs to it counts, as the time for one is limited. A link that is lost does not,
   * nor does whatever waits for the user, for the battery or for the network: nobody is kept on a screen by
   * something that may never come
   */
  running() {
    const { f } = this;
    if (!this.way || this.done || this.trouble || this.pick || this._number()) return false;
    const doing = f.task ?? this.action;
    // Its own firmware the watch puts back alone, once it was told to: left before that, it would go on asking
    const alone = SHORT.includes(doing) || (doing === 'restore' && f.view?.screen === SCREEN.RESTORING);
    return (f.conn === 'on' || RESTARTS.includes(f.again)) &&
      !!((doing && !alone) || this.finished || this.sent?.link || this._renews() || (this.want === 'renew' && !this.wait && !this._late()));
  }

  // JBM's update is on its way, or tried by the watch, whose JBM is then gone into again to see which one it has
  _renews() {
    const { action, renewal: r, want } = this;
    if (want === 'renew') return action === 'self-update' || !!r;
    return want === 'install' && (action === 'self-update' || (!!r && !r.met && !this.finished));
  }

  // Something is written or read, or about to be: the page must stay open
  busy() { return !!this.way && !this.done && !this.trouble && !!(this.want || this.finished || this.sent?.link); }

  // ---- how far it is

  progress() {
    const { f, installer, way } = this, p = installer.progress(), now = this.now();
    if (this.want === 'backup') {
      const at = p?.total ? (p.done * 100) / p.total : 0;
      return { percent: Math.floor(at), left: this._backupLeft(p) };
    }
    let at = 0, left = null;
    const what = this.want === 'helper' || (this.sent && !this.finished && this.want !== 'install') ? 'helper' : this._renews() ? 'renewal' : 'install';
    if (this.topOf !== what) Object.assign(this, { topOf: what, top: 0 });
    if (what !== 'install') {
      // All there, and the watch restarts: once to JBM, or for its update until it is back in it
      const there = what === 'renewal' ? this.renewal : this.sent?.link && this.sent;
      if (there) {
        at = 85 + Math.min(14, ((now - there.at) * 14) / (what === 'renewal' ? 60000 : 25000));
        left = 0;
      } else if (p?.total) {
        at = (p.done * 85) / p.total;
        left = this._left(p, 3);
      }
      this.top = Math.max(this.top, at);
      return { percent: Math.floor(this.top), left: left ?? TAKES[what] * (100 - this.top) / 100, restarts: !!there };
    }
    const ready = READY[way];
    if (this.finished) {
      const s = (now - this.finished.at) / 1000;
      if (this.link === this.finished.link && f.view?.screen !== SCREEN.TRYING) at = SENT + Math.min(CHECKED - SENT - 1, s / 2);
      else at = CHECKED + Math.min(99 - CHECKED, s / 4);
    } else if (p?.total) {
      at = ready + ((SENT - ready) * p.done) / p.total;
      left = this._left(p, 25);
    } else if (way === 'up' && f.program === 'jbm') {
      at = ready;
    } else if (this.action) {
      at = Math.min(Math.max(ready - 1, 0), ((now - this.begun) * ready) / 20000);
    }
    this.top = Math.max(this.top, at);
    const percent = Math.floor(this.top), part = percent < ready ? 0 : percent < SENT ? 1 : percent < CHECKED ? 2 : 3;
    return { percent, left: left ?? TAKES.install * (100 - this.top) / 100, part };
  }

  // The seconds left of a send by what it took so far, and rest after it; null as long as that says little
  _left(p, rest) {
    if (!p?.total || !p.done) return null;
    this.firstAt ||= this.now();
    const s = (this.now() - this.firstAt) / 1000, part = p.done / p.total;
    return s < 5 || part < 0.02 ? null : (s * (1 - part)) / part + rest;
  }

  /*
   * The seconds left of a backup, by the speed so far once there are 5 s of it. A block comes a second or
   * two after the one before: measured from one's end to another's, not to now
   */
  _backupLeft(p) {
    const done = p?.done ?? 0, total = p?.total || BACKUP.chip;
    if (done && done !== this.blocks?.done) {
      const now = this.now(), { from = done, since = now } = this.blocks ?? {};
      this.blocks = { from, since, done, at: now };
    }
    const b = this.blocks, s = b ? (b.at - b.since) / 1000 : 0;
    return (total - done) * (s < 5 ? BACKUP.perByte : s / (b.done - b.from));
  }

  // ---- the screen

  /*
   * What the page shows: name, one of SCREENS; way, step (of the way's) and alert, for the
   * steps beside it; home, whether the way can be left now (running()); changes, whether the file at hand is a program
   * for the RAM that writes to the flash all the same; and what the screen needs
   */
  screen() {
    const { f, installs } = this, way = installs ? 'first' : this.way;
    const s = this._screen();
    const at = installs ? 1 : this.apart ? this.apart.step(this, s) :
      { before: 0, connect1: 1, helper: 1, connect2: 2, backup: 3, 'backup-run': 3, 'fix-nostart': 0, 't-chip': 3, 't-foreign': 1, 't-model': way === 'first' ? 1 : undefined }[s.name];
    const { connect, run, steps } = WAYS[way] ?? {};
    let step = at;
    if (step === undefined && way) {
      const wants = this._wants();
      if (this.done) step = steps - 1;
      else if (s.name === 't-failed' && way === 'first' && (wants === 'helper' || wants === 'backup')) step = wants === 'helper' ? 1 : 3;
      else if (['install', 'helper-up', 'helper-look', 'up-progress', 'fix-install', 't-again', 't-lost'].includes(s.name) || (s.name === 't-failed' && ['install', 'renew'].includes(wants))) step = run;
      else if (['up-info', 'up-helper', 'up-latest'].includes(s.name)) step = 1;
      else if (s.name === 't-notfound' && way === 'first') step = this.sent ? connect : 1;
      else step = connect;
    }
    return { way, step, alert: (s.name.startsWith('t-') && s.name !== 't-again') || ['other-stuck', 'ram-cannot', 'ram-model'].includes(s.name), going: !!this.other && !this.done, changes: way ? way === 'ram' && ram.changes(this) : this.own.why?.leavesFlash === false, home: !!way && !this.running(), model: f.watch, view: f.conn === 'on' ? f.view : null,
      busy: (f.conn === 'connecting' && (!f.again || f.again === 'reload')) || (f.conn === 'on' && !this._ready()),
      notice: this.notice, plain: f.conn === 'on' && f.trust === 'plain', over: this.over, dark: installs, ...s };
  }

  _wants() { return this.trouble?.want ?? this.want; }

  // The number the watch shows. It stays while the watch, allowed to talk, says what it is
  _number() {
    const { f } = this;
    if (f.number) this.number = f.number;
    else if (f.conn === 'off' || this.trouble || (f.conn === 'on' && this._ready())) this.number = null;
    return this.number;
  }

  _screen() {
    const { f, way, trouble: t, pick } = this;
    if (!this.supported) return { name: 'unsupported' };
    const watches = this._watches();
    if (!way) {
      const none = this._none(), is = watchByKey(f.watch);
      return { name: 'start', own: this.own, none, other: none && !!is && !!goesByOther(is, f.released), watches, choice: this._choice() };
    }
    if (this.done && !this.apart) {
      const { version, helper, renewed, alone } = this.done;
      return { name: alone ? 'helper-done' : { first: 'done', up: 'up-done', fix: 'fix-done' }[way], version: numberOf(version)?.join('.'), helper, renewed, alone };
    }
    const n = this._number();
    // The boot manager of other watches shows nothing on one that has its own. This page's own has come since
    if (n) return { name: 'compare', number: n, helper: !/JanusOS/.test(n.name), dark: !this.sent && watchByKey(f.watch)?.jbm !== OTHER.jbm, seconds: Math.max(0, Math.ceil((n.until - this.now()) / 1000)) };
    if (this.aside === 'notfound') return { name: 't-notfound', sent: !!this.other?.unseen(this) };
    if (t?.page === 'refused') return { name: 't-refused' };
    if (t?.page === 'wait') return { name: 't-wait', seconds: Math.max(0, Math.ceil((t.until - this.now()) / 1000)) };
    const on = f.conn === 'on' && this._ready();
    if (on && !this.apart && this._foreign()) return this._misfit();
    if (on && this._chip()) return { name: 't-chip' };
    if (t) return { name: 't-failed', why: t.why, backup: this._wants() === 'backup', want: this._wants(), off: f.conn === 'off', kept: this.kept, onward: !!t.onward, alone: this._wants() === 'renew', runs: f.program === 'janus', starts: on && this.installer.why('start') === null, back: !!this.other && f.program === 'jbm' && !f.strangeTable };
    if (this.apart) return this.apart.screen(this, on);
    // Asked for within the way as another device; and the one that did not come back
    if (pick && !on) return way === 'first' && pick === 'jbm' && !this.over ? { name: 'connect2' } : { name: 't-again', program: pick, started: !!this.finished };
    if (on && (this._bad().length || this._none())) return this._mismatch();
    const offer = this._offered();
    // Not on the way by itself any more once the user has to connect
    if ((this.want || this.finished || this.sent?.link) && (this.met || on)) {
      const s = this._doing(on);
      if (s) return s;
      if (this.want === 'backup') return { name: 'backup-run', ...this.progress() };
      return { name: { first: 'install', up: 'up-progress', fix: 'fix-install' }[way], version: offer?.version, ...this.progress() };
    }
    if (!on && this.met) return this._lost(true);
    if (way === 'first') {
      if (!this.agreed) return { name: 'before', ticked: this.ticked, stock: on && f.program === 'stock' && this.pressed };
      if (on && f.program === 'jbm') return { name: 'backup', menu: f.view.screen === SCREEN.MENU, can: !f.view.noBackup };
      return { name: this.sent ? 'connect2' : 'connect1' };
    }
    if (way === 'up') return on ? this._news(offer) : { name: 'up-connect' };
    return { name: this.seen || this.met ? 'fix-connect' : 'fix-nostart' };
  }

  // What is under way, where it is the same on each way: null where the way has its own screen for it
  _doing(on) {
    const { f } = this;
    if (this.want === 'helper' || (this.sent?.link && !this.want)) return { name: 'helper', ...this.progress() };
    if (this.wait && on) return { name: 't-battery', wait: this.wait, battery: f.view?.battery ?? null, least: BATTERY_MIN };
    // A link to the new one as it is tried goes again by itself, with nobody having asked for that
    const tried = !!this.renewal && f.conn === 'connecting' && this.now() - this.since < MOVED_MS;
    if (this._renews() && (f.conn === 'on' || RESTARTS.includes(f.again) || tried)) return { name: 'helper-up', due: this.due, alone: this.want === 'renew', ...this.progress() };
    if (this.want === 'renew' && (f.conn === 'on' || RESTARTS.includes(f.again))) return { name: 'helper-look', alone: true };
    const idle = this.want === 'renew' && f.program === 'janus';
    if (!on && this.met && !this.action && !this.finished) return this._lost(idle);
    if (f.conn !== 'on' && f.again && !RESTARTS.includes(f.again)) return this._lost(idle);
    return null;
  }

  // The watch is not the one picked: which it is, if there is something for it here; or one not known at all, or that
  // nothing is released for and goes by that, whose own firmware is still there and can be backed up
  _mismatch() {
    const { f } = this, b = this._bad()[0], watches = this._watches(), is = watchByKey(b?.model);
    return { name: 't-model', found: watches.includes(b?.model) ? b.model : null, called: b?.called ?? null, watches, held: this.files.held(b?.model ?? f.watch),
      unknown: (!!b?.reason.endsWith('-unknown') || b?.reason === 'jbm-foreign' || (!!is && !!goesByOther(is, f.released))) && f.program !== 'janus' && !this.over };
  }

  // The boot manager on it is for other watches: why it cannot put the watch's own firmware back, if it cannot for good.
  // On which of its screens it is nobody at the watch sees: whichever it is, the press gets it to the menu first
  _misfit() {
    const why = this.installer.why('restore');
    return { name: 't-foreign', why: NEVER.includes(why?.reason) ? why : null, dark: true };
  }

  // idle: nothing was under way; then, what comes once it is there again; long: gone for a while, and the user
  // is shown what they can do
  _lost(idle) { return { name: 't-lost', idle, then: ['backup', 'ram'].includes(this.want) ? this.want : idle || ['restore', 'renew'].includes(this.want) ? 'idle' : 'send', long: this.now() - this.since >= GONE_MS }; }

  // The user's own file in place of a release's JanusOS, or null
  _own() {
    const { own } = this.files;
    return own && own.program !== 'jbm' ? own : null;
  }

  // What would be installed: { version, newest, chosen } of the release, by whom it was; or of the user's own file
  _offered() {
    const own = this._own(), { files, f: { watch } } = this;
    if (own) return { version: own.version, own: true };
    const { version } = files.release(watch, 'janus') ?? {};
    return version ? { version, newest: files.versions(watch).some((r) => r.version === version && r.is === 'newest'), chosen: files.version === version } : null;
  }

  // What there is to choose from, the versions for the watch picked, and which it is; or the file in their place. held, a
  // newer one than there are, which nothing here can install, unless the watch has it
  _choice(picked = this._offered()?.version, has = null) {
    const { files, f: { watch } } = this, held = files.held(watch);
    return { own: this._own(), versions: files.versions(watch), picked, held: atLeast(has, held) ? null : held };
  }

  // The version the program on the watch says it is
  _has() { return /(\d\S*)$/.exec(this.f.version ?? '')?.[1] ?? null; }

  _news(offer) {
    const has = this._has();
    // No JanusOS is released for the watch, but they have a file of its boot manager: that alone
    if (!offer && this.manifest && this._ownHelper()) offer = { version: has, chosen: true };
    // Its list is still on its way
    if (!offer) return { name: 'up-connect', busy: true };
    const a = numberOf(has), b = numberOf(offer.version), older = !!(a && b) && compareNumbers(a, b) > 0, helper = this._helper();
    // One that is older than the watch's is no news, unless it is what they want
    if (offer.own || (has !== offer.version && (!older || offer.chosen))) return { name: 'up-info', has, older, ...offer, helper, choice: this._choice(undefined, has) };
    const choice = this._choice(has, has), { versions } = choice;
    // It may be none of the list, and is what is chosen all the same, so that each of them can be
    if (!versions.some((r) => r.version === has)) choice.versions = [{ version: has, is: 'here' }, ...versions];
    if (helper?.is === 'newer') return { name: 'up-helper', helper, has, alone: true, choice };
    return { name: 'up-latest', helper, has, version: offer.version, newer: older, same: !older && offer.chosen && !offer.newest, held: !older && !offer.chosen && !!choice.held, choice };
  }
}
