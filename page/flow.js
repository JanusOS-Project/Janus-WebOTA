// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The way through the page: which screen there is now, and what is done next without a press. There
 * are three ways, each with its steps: the first install, an update, a repair. The user says what they
 * want once, by the button that begins it; from there want is it, until the watch has it, and what
 * is done for it follows from the program that answers: JBM goes to the watch's own firmware, a backup and
 * JanusOS to JBM, an update to JanusOS. A link lost, a battery too low or a reload under it changes
 * nothing of that; a reason that needs the user is a screen of its own (trouble).
 *
 * Nothing here is a browser's, and no text either: screen() gives names and values, and view.js the
 * words. What may be written, and when, is not decided here but in lib/rules.js.
 */
import { compareNumbers, numberOf } from '../lib/manifest.js';
import { plain } from '../lib/reasons.js';
import { SCREEN } from '../lib/remote.js';
import { BATTERY_MIN, FAILED, powerWhy } from '../lib/rules.js';
import { watchWords } from '../lib/watch-words.js';
import { WATCHES } from '../lib/watches.js';

// The steps of each way: where the watch is connected to, and where it is written to
export const WAYS = { first: { steps: 6, connect: 2, run: 4 }, up: { steps: 4, connect: 0, run: 2 }, fix: { steps: 4, connect: 1, run: 2 } };

// Its battery and charger: waited for, and gone on by itself
const POWER = ['charger', 'battery-low', 'battery-unknown'];
// JBM's screens on which somebody at the watch decides, or nothing can be stopped
const LEFT = [SCREEN.CHECKING, SCREEN.RESTORE_ASK, SCREEN.RESTORING, SCREEN.RESTORE_REFUSED, SCREEN.POWER_OFF];
// Restarts that were asked for, by what is waited for (install.js expect.what)
const RESTARTS = ['jbm-first', 'into-jbm', 'jbm-restarts', 'jbm-starts', 'janus-starts', 'janus-trial'];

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

// Where the percent of an install stands as each of its parts ends
const READY = { first: 12, up: 10, fix: 0 }, SENT = 82, CHECKED = 92;
// Seconds, as far as nothing is measured yet
const TAKES = { helper: 20, install: 185 };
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
    // The user has ticked that they know what cannot be undone, and then went on; they see JBM's menu;
    // they picked the watch since the page was loaded
    this.ticked = false;
    this.agreed = false;
    this.seen = false;
    this.pressed = false;
    // 'helper', 'backup' or 'install', and what comes after a backup that is stopped
    this.want = null;
    this.next = null;
    // JBM was sent, JanusOS was sent, each taken: when, over which link; the end of the way; and whether
    // every packet of the last one went
    this.sent = null;
    this.finished = null;
    this.whole = false;
    this.done = null;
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

  _beat() {
    this.tick();
    this.clock.setTimeout(() => this._beat(), BEAT_MS);
  }

  // ---- what the user presses

  // After a reload: the way they were on, and the watch looked for without a question
  resume() {
    const m = this.memory.get();
    if (!m?.way || !WAYS[m.way]) return;
    Object.assign(this, { way: m.way, seen: !!m.seen });
    if (m.sent) this.sent = { at: 0, link: null };
    this._offer();
    this.connector.afterReload();
    this.tick();
  }

  press(name, value) {
    const p = this[`press_${name}`]?.call(this, value);
    this.tick();
    return p;
  }

  press_model(key) { if (WATCHES.some((w) => w.key === key)) this.installer.pick(key); }

  press_way(way) {
    this._reset();
    this.way = way;
    this._offer();
  }

  // Back to the start: whatever is connected is let go
  press_start() {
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
    const { hint } = this.f;
    try {
      await this.connector.connect();
    } catch {
      // A reason the user can do something about is the new hint's (_hinted())
      if (!this.f.hint || this.f.hint === hint) this.notice = 'connect-failed';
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

  async press_backup() {
    const { way } = this;
    const where = await this.place(this.f.watch).catch(() => null);
    if (!where || this.way !== way || this.want) return;
    this.where = where;
    this.want = 'backup';
    this.fails = 0;
    this.trouble = null;
    this.tick();
  }

  press_skipbackup() {
    this.trouble = null;
    this.fails = 0;
    if (this.f.task === 'backup') this.next = 'install';
    else this.want = 'install';
  }

  // After a trouble: the same again
  press_again() {
    const { trouble: t, f } = this;
    this.trouble = null;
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
    const other = this.f.bad?.find((b) => b.model)?.model;
    this.press_model(other);
  }

  press_other() {
    this.want = null;
    this.sent = null;
    this._leave();
    this.connector.disconnect();
  }

  // Too little battery, and no time for it: a JanusOS that starts is started
  async press_later() {
    this.want = null;
    if (this.installer.why('start') === null) await this.installer.run('start').catch(() => {});
    this.press_start();
  }

  // A package of the user's own, in place of the release's
  async press_file(bytes) {
    this.own = { file: null, why: null };
    this.files.drop();
    if (!bytes) return;
    try {
      this.own.file = await this.files.take(bytes);
      if (this.own.file.model !== this.f.watch) this.press_model(this.own.file.model);
    } catch (e) {
      this.own.why = plain(e);
    }
    this.onChange();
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
    if (this.next && f.task === 'backup') installer.stop();
    const p = this.action && installer.progress();
    if (p?.total && p.done >= p.total) this.whole = true;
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
    const m = this.way && !this.done ? { way: this.way, seen: this.seen, sent: !!this.sent } : null, s = JSON.stringify(m);
    if (s === this.saved) return;
    this.saved = s;
    this.memory.set(m);
  }

  // What the release has, or the user's own file; and JanusOS's package on its way already
  _offer() {
    this._list();
    this.files.file(this.f.watch, 'janus').catch(() => {});
  }

  _list() {
    this.missing = null;
    this.files.manifest().then((m) => { this.manifest = m; }, (e) => { this.missing = plain(e); }).then(() => this.tick());
  }

  // The watches the release is for; all of them as long as its list is not here
  _watches() {
    const { manifest: m } = this;
    return WATCHES.map((w) => w.key).filter((k) => !m || (m.models[k]?.stock && m.models[k].janus));
  }

  // Nothing to be had for the watch picked, by the release or as the user's own file
  _none() { return !this._watches().includes(this.f.watch) && this.files.own?.model !== this.f.watch; }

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
    if (h && h !== this.hint) {
      this.hint = h;
      this._hinted(h);
    }
    if (f.conn !== 'off' || this.trouble || !this.met || this.pick) return;
    // The user has the watch's own firmware put back: nothing of ours is on it any more
    if (this.view.screen === SCREEN.RESTORING && !this.want) return this.press_start();
    // On its own firmware nothing of ours is under way that is worth going on with: picked again
    if (f.program === 'stock') {
      if (this.sent) this.pick = 'jbm';
      else this._again();
      return;
    }
    if (this.rounds++ < ROUNDS) this.connector.retry();
    else this.pick = this.finished ? 'janus' : f.program ?? 'jbm';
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
      this._arrive();
    }
    if (f.bad?.length) return;
    // What is new cannot be said without the release's list
    if (this.way === 'up' && !this.want && !this._offered() && this.missing) return this._fail(this.missing);
    this._drive();
  }

  get over() { return !!(this.f.takenOver || this.f.view?.takenOver); }

  // A link that is new: where on the way this is, and which way
  _arrive() {
    const { f } = this;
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
        if (this.whole && this._has() === this._offered()?.version) this._end();
        // Else an update that was cut short is begun again
        return;
      }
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
      if (this.way === 'up') this.way = 'fix';
      // Without a press since the page was loaded nothing is written
      if (this.pressed) this.want = 'install';
      else this.trouble = { page: 'failed', why: { reason: 'not-installed' }, want: 'install' };
    }
  }

  _end() {
    this.done = { version: this.f.version };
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
    if (this.finished) return this._checked();
    if (!this.want) return;
    const action = this.want === 'backup' ? 'backup' : { stock: 'send-jbm', jbm: 'install', janus: 'update' }[f.program];
    const kind = { 'send-jbm': 'stock', install: 'janus', update: 'janus' }[action];
    const file = kind && this._file(kind);
    if (kind && !file) return;
    // A backup writes nothing, but JBM begins it only as it begins an install
    const why = installer.why(action, file ?? undefined, this.agreed) ?? (action === 'backup' ? powerWhy(f.view) : null);
    if (why) return this._cannot(why);
    if (this.now() < this.notBefore) return;
    this.wait = null;
    this._run(action, file);
  }

  // JanusOS is all there: JBM reads it back and starts it; or says what is wrong with it
  _checked() {
    const { f, finished: x } = this, v = f.view;
    if (f.program === 'jbm' && v && v.seq > x.seq && (v.screen === SCREEN.MENU || FAILED.includes(v.screen))) {
      this.finished = null;
      this._fail(watchWords(v.why) ?? { reason: 'came-broken' });
    } else if (this.now() - x.at > CHECKS_MS) {
      this.finished = null;
      this._fail({ reason: 'not-back' });
    }
  }

  // The package of a kind; null until it is here
  _file(kind) {
    const key = `${this.f.watch} ${kind}`;
    if (this.had?.key === key && this.had.own === this.files.own) return this.had.file;
    if (this.getting !== key) {
      this.getting = key;
      const { own } = this.files;
      this.files.file(this.f.watch, kind).then((file) => { this.had = { key, file, own }; }, (e) => { if (this.want) this._fail(plain(e)); })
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
      this._anew();
      return;
    case 'not-at-menu':
      if (FAILED.includes(v.screen)) this._fail(watchWords(v.why) ?? { reason: 'screen-other', screen: v.screen });
      else if (!LEFT.includes(v.screen) && this.now() - this.view.at > STRAY_MS) this._run('to-menu');
      return;
    default: this._fail(why);
    }
  }

  async _run(action, file) {
    const { installer, link } = this;
    this.action = action;
    this.begun = this.now();
    this.firstAt = 0;
    this.blocks = null;
    if (action !== 'to-menu' && action !== 'reboot') {
      this.top = 0;
      this.whole = false;
    }
    let end;
    try {
      const to = action === 'backup' ? await this.where.open() : {};
      end = await installer.run(action, { file, agreed: this.agreed, ...to });
    } catch (e) {
      end = { name: action, failed: true, why: plain(e), lost: false };
    }
    this.action = null;
    if (this.way) this._ended(action, end, link);
    this.tick();
  }

  _ended(action, end, link) {
    const { installer } = this;
    if (!end) {
      this.fails = 0;
      this.refreshed = false;
      if (action === 'send-jbm') this.sent = { at: this.now(), link };
      // Over the link the package went: an update has another by now than the one it began on
      if (action === 'install' || action === 'update') this.finished = { at: this.now(), link: installer.link, seq: this.f.view?.seq ?? -1 };
      if (action === 'backup') this.want = 'install';
      // Its error screen is there until the link goes
      if (action === 'reboot') this._leave(true);
      return;
    }
    if (!end.failed) {
      this.want = this.next;
      this.next = null;
      return;
    }
    const { why } = end;
    if (this.next) {
      this.want = this.next;
      this.next = null;
      return;
    }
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

  _fail(why) { this.trouble = { page: 'failed', why: why ?? { reason: 'link-failed' }, want: this.want }; }

  // Something is written, or about to be: the page must stay open
  busy() { return !!this.way && !this.done && !this.trouble && !!(this.want || this.finished || this.sent?.link); }

  // ---- how far it is

  progress() {
    const { f, installer, way } = this, p = installer.progress(), now = this.now();
    if (this.want === 'backup') {
      const at = p?.total ? (p.done * 100) / p.total : 0;
      return { percent: Math.floor(at), left: this._backupLeft(p) };
    }
    let at = 0, left = null;
    const helper = this.want === 'helper' || (this.sent && !this.finished && this.want !== 'install');
    if (this.topOf !== helper) Object.assign(this, { topOf: helper, top: 0 });
    if (helper) {
      if (this.sent?.link) {
        at = 85 + Math.min(14, (now - this.sent.at) * 14 / 25000);
        left = 0;
      } else if (p?.total) {
        at = (p.done * 85) / p.total;
        left = this._left(p, 3);
      }
      this.top = Math.max(this.top, at);
      return { percent: Math.floor(this.top), left: left ?? TAKES.helper * (100 - this.top) / 100, restarts: !!this.sent?.link };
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
   * steps beside it; and what the screen needs
   */
  screen() {
    const { f, way } = this;
    const s = this._screen();
    const at = { before: 0, connect1: 1, helper: 1, connect2: 2, backup: 3, 'backup-run': 3, 'fix-nostart': 0, 't-model': way === 'first' ? 1 : undefined }[s.name];
    const { connect, run, steps } = WAYS[way] ?? {};
    let step = at;
    if (step === undefined && way) {
      const wants = this._wants();
      if (this.done) step = steps - 1;
      else if (s.name === 't-failed' && way === 'first' && (wants === 'helper' || wants === 'backup')) step = wants === 'helper' ? 1 : 3;
      else if (['install', 'up-progress', 'fix-install', 't-again', 't-lost'].includes(s.name) || (s.name === 't-failed' && wants === 'install')) step = run;
      else if (['up-info', 'up-latest'].includes(s.name)) step = 1;
      else if (s.name === 't-notfound' && way === 'first') step = this.sent ? connect : 1;
      else step = connect;
    }
    return { way, step, alert: s.name.startsWith('t-') && s.name !== 't-again', model: f.watch, view: f.conn === 'on' ? f.view : null,
      busy: (f.conn === 'connecting' && (!f.again || f.again === 'reload')) || (f.conn === 'on' && !this._ready()),
      notice: this.notice, plain: f.conn === 'on' && f.trust === 'plain', over: this.over, ...s };
  }

  _wants() { return this.trouble?.want ?? this.want; }

  _screen() {
    const { f, way, trouble: t, pick } = this;
    if (!this.supported) return { name: 'unsupported' };
    const watches = this._watches();
    if (!way) return { name: 'start', own: this.own, none: this._none(), watches };
    if (this.done) return { name: { first: 'done', up: 'up-done', fix: 'fix-done' }[way], version: numberOf(this.done.version)?.join('.') };
    // It stays while the watch, allowed to talk, says what it is
    if (f.number) this.number = f.number;
    else if (f.conn === 'off' || this.trouble || (f.conn === 'on' && this._ready())) this.number = null;
    const { number: n } = this;
    if (n) return { name: 'compare', number: n, helper: !/JanusOS/.test(n.name), seconds: Math.max(0, Math.ceil((n.until - this.now()) / 1000)) };
    if (this.aside) return { name: 't-notfound' };
    if (t?.page === 'refused') return { name: 't-refused' };
    if (t?.page === 'wait') return { name: 't-wait', seconds: Math.max(0, Math.ceil((t.until - this.now()) / 1000)) };
    if (t) return { name: 't-failed', why: t.why, backup: this._wants() === 'backup', want: this._wants(), off: f.conn === 'off' };
    const on = f.conn === 'on' && this._ready();
    // Asked for within the way as another device; and the one that did not come back
    if (pick && !on) return way === 'first' && pick === 'jbm' && !this.over ? { name: 'connect2' } : { name: 't-again', program: pick, started: !!this.finished };
    if (on && (f.bad?.length || this._none())) {
      const b = f.bad?.[0];
      return { name: 't-model', found: watches.includes(b?.model) ? b.model : null, called: b?.called ?? null, watches };
    }
    const offer = this._offered();
    // Not on the way by itself any more once the user has to connect
    if ((this.want || this.finished || this.sent?.link) && (this.met || on)) {
      if (this.want === 'helper' || (this.sent?.link && !this.want)) return { name: 'helper', ...this.progress() };
      if (this.wait && on) return { name: 't-battery', wait: this.wait, battery: f.view?.battery ?? null, least: BATTERY_MIN };
      if (!on && this.met && !this.action && !this.finished) return this._lost(false);
      if (f.conn !== 'on' && f.again && !RESTARTS.includes(f.again)) return this._lost(false);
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

  // idle: nothing was under way; long: gone for a while, and the user is shown what they can do
  _lost(idle) { return { name: 't-lost', idle, long: this.now() - this.since >= GONE_MS }; }

  // What would be installed: { version, changes } of the release, or of the user's own file
  _offered() {
    const own = this.files.own;
    if (own && own.kind !== 'stock') return { version: own.version, own: true };
    return this.manifest && { version: this.manifest.version, changes: this.manifest.changes };
  }

  // The version the program on the watch says it is
  _has() { return /(\d\S*)$/.exec(this.f.version ?? '')?.[1] ?? null; }

  _news(offer) {
    const has = this._has();
    // Its list is still on its way
    if (!offer) return { name: 'up-connect', busy: true };
    const a = numberOf(has), b = numberOf(offer.version);
    const newer = !offer.own && a && b && compareNumbers(a, b) > 0;
    if (!offer.own && (has === offer.version || newer)) return { name: 'up-latest', has, version: offer.version, newer };
    return { name: 'up-info', has, ...offer };
  }
}
