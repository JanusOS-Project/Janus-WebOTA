// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The installs and updates, from the link up to JanusOS started: what is done at the watch, in
 * which order, and what is waited for in between. It is the sequence of JanusOS's own page
 * (tools/webota/src/app.js there), moved here without a change to what the watch is sent;
 * test/install.test.mjs holds the two against each other, message by message, whatever goes wrong
 * on the way.
 *
 * An action JBM takes from its menu is driven here through its screens, as its own buttons would. A
 * restart of the watch is waited for; whoever has the radio connects again (connect.js for a
 * browser) and gives the link to take(). What was asked of the watch is stopped only by stop(), and
 * is not gone on with: stopped or failed, the watch is back at its menu, and it is begun again
 * from its start.
 *
 * Nothing here is a browser's: the time comes as clock, { now() in ms, setTimeout, clearTimeout }.
 */
import { BackupReceiver, endStatus } from './backup.js';
import { REBOOT, reboot } from './control.js';
import { DfuError, ERR, IMG, MSG } from './protocol.js';
import { plain } from './reasons.js';
import { ANSWER, Remote, SCREEN } from './remote.js';
import { FAILED, actionWhy, backToMenu, missing, powerWhy } from './rules.js';
import { DfuSender } from './sender.js';
import { watchWords } from './watch-words.js';
import { OTHER, answersAs, askDevice, checkWatch, ownFirmware, strangeTable, takenOver, watchByKey } from './watches.js';

// The packets sent ahead of the watch's answer (DfuSender's rspFreq)
const RSP_FREQ = 4;

// What is waited for or done within an action, where its bytes do not say it (progress().step)
export const STEPS = ['last-packet', 'package-check', 'stock-checks', 'into-jbm', 'jbm-checks', 'ram-starts', 'stopping'];

// The screens the watch counts an action's progress on
const COUNTED = [SCREEN.BACKING_UP, SCREEN.RECEIVING, SCREEN.RECEIVING_SELF, SCREEN.ERASING];

const at = (...s) => (v) => s.includes(v.screen);

// The watch picked as the watch and a backup's file are told it: none, for one the page does not know
const told = (key) => (key === OTHER.key ? '' : key ?? '');

// Why the watch went to v instead, in its own words if it has any
function wentTo(v) {
  const said = watchWords(v.why);
  if (said) return new DfuError(said.reason, said);
  return new DfuError('screen-other', { screen: v.screen });
}

export class Installer {
  /**
   * @param o  clock; watch, the key of the watch picked (watches.js);
   *           onChange(), called after each change of the facts or of the progress;
   *           log(level, what, more), for a developer;
   *           reconnect(link), asked to connect again after link has gone, until expect.until, to
   *           the program expect.program, as expect is still the same;
   *           besides(link, facts), asked with each new link once the watch has said what it is and no
   *           action uses it, what else a page wants to know;
   *           picks, false where the watch is found again without its user although it is another
   *           Bluetooth device after a restart: it is not waited for as long then;
   *           check(action, facts, file, agreed), in place of the rules (whyNot), for the tests
   */
  constructor(o) {
    this.clock = o.clock;
    this.log = o.log ?? (() => {});
    this.onChange = o.onChange ?? (() => {});
    this.reconnect = o.reconnect ?? (() => {});
    this.besides = o.besides ?? null;
    this.picks = o.picks ?? true;
    this.check = o.check ?? missing;
    // The facts (rules.js); and for whoever shows them version, nandId, nand (the chip's geometry),
    // vendor and parts (what JBM read of the watch's own firmware, and its partitions); again, what is connected to again;
    // hint, why the user has to; number, { digits, until }, to be compared with the watch's now
    this.f = { conn: 'off', watch: o.watch ?? null };
    this.link = null;
    this.remote = null;
    // What the watch restarts into after what was asked: { what, program, until }; null if
    // the link going now is not looked for
    this.expect = null;
    // The link let go by the user, not lost: not connected to again
    this.letGo = false;
    this.screenWaits = [];
    /*
     * The view's change count when the page last answered on the watch. The watch answers at once
     * and sends its next screen later: until then the view is the one answered on, which a wait
     * after the answer must not take for the screen it waits for.
     */
    this.answeredSeq = -1;
    // What stop() does to the action under way, null where it cannot be stopped now; stop() called
    this.stopper = null;
    this.stopping = false;
    // A package under way, not all of it there yet
    this.sending = false;
    /*
     * JBM has begun a program in its RAM, until the next action or disconnect(). Who connects to that is not sure to
     * have the watch: a JanusOS in RAM is another Bluetooth device at each start. So the session is only taken up again by
     * the key the watch has, no number shown (connect.js), and take() asks it what it is and nothing else
     */
    this.asksOnly = false;
    this.agreed = false;
    this.p = this._begin();
  }

  // Another watch picked: what is known of the one connected is held against it
  pick(key) {
    this.f.watch = key;
    this.facts();
    this.changed();
  }

  /*
   * The watches that the list has something for, by their keys, once whoever picks the packages has read it. As long as
   * it is not said, no JBM goes to one that may have its own there (watches.js goesByOther)
   */
  released(keys) {
    this.f.released = keys;
    this.facts();
    this.changed();
  }

  facts() {
    const f = this.f, watch = f.watch === OTHER.key ? OTHER : watchByKey(f.watch);
    f.bad = watch ? checkWatch(watch, f) : [];
    f.takenOver = f.ftab?.length ? takenOver(f.ftab) : undefined;
    // Of a watch the program does not know, any table may be the one it came with
    f.strangeTable = !!watchByKey(f.model) && !!f.ftab?.length && strangeTable(f.ftab);
  }

  changed() {
    this._percent();
    this.onChange();
  }

  // ---- the link

  /*
   * A link up: what answers it, asked (the watch's firmware by its name, which asks nothing back);
   * JBM's screen followed. A restart waited for is over only once the watch has said what it is: a link
   * that goes before that was not it yet, and gone() has it connected to again, until the same time
   */
  async take(l) {
    const { f, asksOnly } = this;
    this.link = l;
    l.onDisconnect = () => this.gone(l);
    for (const k of ['program', 'version', 'model', 'nandId', 'ftab', 'nand', 'view', 'info', 'vendor', 'parts', 'ramLoad', 'trust', 'moves', 'jbm']) delete f[k];
    f.name = l.name;
    f.conn = 'on';
    f.again = null;
    f.hint = null;
    // What the name alone tells, until the watch is asked
    this.facts();
    this.letGo = false;
    this.answeredSeq = -1;
    this.log(5, 'connected', { name: f.name });
    if (ownFirmware(f.name)) {
      f.program = 'stock';
      this.expect = null;
      this.facts();
      this.changed();
      return;
    }
    this.changed();
    const d = await askDevice(l, told(f.watch), { log: this.log }).catch((e) => { this.log(20, 'asking-failed', plain(e)); return null; });
    if (!this.link?.live || this.link !== l) return;
    if (!d) {
      // A JBM older than the page, or a watch that does not answer: nothing is written to it
      this.log(15, 'says-nothing');
      f.program = /JanusOS/.test(f.name) ? 'janus' : 'jbm';
    } else {
      this.expect = null;
      Object.assign(f, { model: d.model, version: d.version, nandId: d.nandId, info: d.info, program: d.janus ? 'janus' : 'jbm', vendor: d.vendor, parts: d.parts, ramLoad: d.ramLoad, moves: d.moves, jbm: d.jbm });
      // Plain only with a program that has no session: one that has it takes nothing so
      f.trust = l.sealed ? 'sealed' : d.gate ? undefined : 'plain';
      if (d.ftab.length) f.ftab = d.ftab;
      if (d.nand) f.nand = d.nand;
      this.log(5, 'device', { version: d.version, model: d.model });
    }
    this.facts();
    if (f.program === 'jbm' && !asksOnly) {
      this.remote = new Remote(l, (v) => this._view(v));
      await this.remote.start().catch((e) => this.log(20, 'screen-failed', plain(e)));
    }
    if (this.besides && !asksOnly) await this._askBesides(l);
    if (this.link === l) this.changed();
  }

  // Its requests and an action's must not share the link (protocol.js Endpoint): the actions
  // wait, as for one of their own
  async _askBesides(l) {
    const { f } = this;
    while (f.task && this.link === l) await this._sleep(200);
    if (this.link !== l) return;
    f.task = 'asking';
    this.p = this._begin();
    this.changed();
    try {
      await this.besides(l, f);
    } finally {
      f.task = null;
    }
  }

  // The link l has gone, of itself or let go
  gone(l) {
    const { f } = this;
    if (this.link !== l) return;
    this.link = null;
    /*
     * What the page asked of JBM fails with the link, on the watch too, which goes back
     * to its menu, saying why: connected to again, for the page to show its word on it. Not after
     * the user let it go
     */
    const mine = this.letGo;
    this.letGo = false;
    if (!this.expect && !mine && f.program === 'jbm' && ((f.task && this.p.watch) || f.ended?.lost)) {
      this.expect = { program: 'jbm', what: 'lost', until: this.clock.now() + 60000 };
    }
    // In the middle of a package JBM has nothing new to start yet: it is JBM that comes back, which matters
    // where JanusOS is another device
    if (this.expect && f.moves && this.sending) this.expect.program = f.program;
    this.remote?.gone();
    this.remote = null;
    // The request under way fails now, not at its timeout
    l.endpoint?.lost(new DfuError('link-gone'));
    for (const w of this.screenWaits.splice(0)) w.no(new DfuError('link-gone'));
    f.conn = 'off';
    delete f.view;
    // One that has not said yet what it is was still waited for: past its time too, for reconnect to say so
    if (this.expect && (this.clock.now() < this.expect.until || !f.program)) {
      this.log(5, 'connecting-again', { what: this.expect.what });
      this.reconnect(l);
    } else {
      this.log(15, 'disconnected');
      this.expect = null;
    }
    this.changed();
  }

  // The link let go by the user, and not looked for again; nor is one waited for by the action under way, which
  // would go on writing over the next link, whatever that was made for
  disconnect() {
    this.expect = null;
    this.asksOnly = false;
    this.letGo = true;
    this.left = true;
    this.link?.disconnect();
  }

  // ---- JBM's screen

  _view(v) {
    const { f } = this;
    f.view = v;
    // An action that failed with the link: the watch's own word on it, at its menu once connected again
    if (v && f.ended?.lost && (v.screen === SCREEN.MENU || FAILED.includes(v.screen))) {
      f.ended.lost = false;
      if (v.why) f.ended.why = watchWords(v.why);
    }
    for (const w of this.screenWaits.slice()) {
      if (v && w.want(v)) {
        this.screenWaits.splice(this.screenWaits.indexOf(w), 1);
        w.yes(v);
      }
    }
    this.changed();
  }

  /*
   * The view once want(view) holds, at most ms from now, over link alone, the one answer() gave: one that
   * has gone meanwhile fails it as it fails a wait under way. The next link's views say nothing of it
   */
  screen(want, ms, link = this.link) {
    const { clock, f } = this, since = this.answeredSeq;
    if (!link || this.link !== link) return Promise.reject(new DfuError('link-gone'));
    const ok = (v) => v.seq > since && want(v);
    if (f.view && ok(f.view)) return Promise.resolve(f.view);
    return new Promise((yes, no) => {
      const w = { want: ok, yes: (v) => { clock.clearTimeout(t); yes(v); }, no: (e) => { clock.clearTimeout(t); no(e); } };
      const t = clock.setTimeout(() => {
        this.screenWaits.splice(this.screenWaits.indexOf(w), 1);
        no(new DfuError('screen-missing', { screen: f.view?.screen }));
      }, ms);
      this.screenWaits.push(w);
    });
  }

  /*
   * After an answer that takes the watch off its menu: the first view want(view) holds of, or the
   * menu again, saying why it did not go, as off its charger. The menu sent again only as its
   * battery changed is not that one
   */
  offMenu(want, ms, link) {
    let last = this.f.view;
    return this.screen((x) => {
      const prev = last;
      last = x;
      if (x.screen !== SCREEN.MENU) return want(x);
      return prev.screen !== SCREEN.MENU || x.why !== prev.why ||
        (x.battery === prev.battery && x.charging === prev.charging);
    }, ms, link);
  }

  /*
   * A button of the watch's screen, as a tap on the watch. Gives the link it went over, for screen(): the watch's
   * answer can be here before the write it is to is over, and the link go in between
   */
  async answer(a) {
    const { link } = this;
    this.answeredSeq = this.f.view.seq;
    await this.remote.answer(a, this.f.view.screen);
    return link;
  }

  // ---- an action: one at a time, its progress, stop() to end it

  /*
   * The action's progress: the page's bytes sent, and the percent last shown; watch, for one that
   * JBM carries out on its screens, whose percent is the watch's own (its view's percent, or
   * the blocks it has erased); said, once the watch has given its reason on a screen of its own, which
   * its menu's next word is not
   */
  _begin() {
    return { done: 0, total: 0, t0: this.clock.now(), step: '', pct: 0, watch: false, said: false, seq: null };
  }

  _percent() {
    const { f, p } = this, v = f.view;
    if (!f.task) return;
    if (p.watch && v && COUNTED.includes(v.screen)) {
      p.pct = v.screen === SCREEN.ERASING ? (v.total ? Math.floor((v.done * 100) / v.total) : 0) : v.percent;
    } else {
      p.pct = p.total ? Math.floor((p.done * 100) / p.total) : 0;
    }
  }

  /*
   * How far the action under way is: { percent, done, total (bytes), ms (since it began), step (one of
   * STEPS or ''), screen (what the watch shows), stoppable }, null without one
   */
  progress() {
    const { f, p } = this;
    if (!f.task) return null;
    return { percent: p.pct, done: p.done, total: p.total, ms: this.clock.now() - p.t0,
      step: this.stopping ? 'stopping' : p.step, screen: f.view?.screen, stoppable: !!this.stopper && !this.stopping };
  }

  /*
   * An action, the only one: one that does not get to its end is left in f.ended, with why if it
   * failed, the watch's word on it where the watch has one, until the next one. Neither is gone
   * on with
   */
  async task(name, fn) {
    const { f } = this;
    if (f.task) return;
    f.task = name;
    f.ended = null;
    this.stopper = null;
    this.stopping = false;
    this.left = false;
    this.asksOnly = false;
    const seq0 = f.view?.seq ?? -1;
    this.p = this._begin();
    this.log(5, 'begin', { task: name });
    this.changed();
    try {
      await fn();
    } catch (e) {
      const lost = !this.link?.connected;
      // A restart it asked for does not come; but a link gone meanwhile is connected to again
      if (!lost) this.expect = null;
      this.stopper = null;
      if (this.stopping) {
        this.step('stopping');
        await this.backToItsMenu();
        f.ended = { name, failed: false, why: null, percent: this.p.pct };
        this.log(15, 'stopped', { task: name });
      } else {
        let why = plain(e);
        if (!lost && this.remote) {
          const v = await this.settled(seq0);
          if (v?.why && !this.p.said && v.seq !== this.p.seq) why = watchWords(v.why);
          else if (!v) await this.backToItsMenu();
        }
        f.ended = { name, failed: true, why, lost, percent: this.p.pct };
        this.log(20, 'failed', { task: name, ...plain(e) });
      }
    } finally {
      f.task = null;
      this.stopper = null;
      this.stopping = false;
      this.changed();
    }
  }

  /*
   * After an action that failed with the link up: the watch back at its menu, or on its error screen,
   * for why; null if it is still where the action left it, or did not move at all (seq0, its view
   * as the action began)
   */
  async settled(seq0) {
    const v = this.f.view;
    if (!v || (v.screen === SCREEN.MENU && v.seq <= seq0)) return null;
    return this.screen((x) => x.screen === SCREEN.MENU || FAILED.includes(x.screen), 5000).catch(() => null);
  }

  /*
   * The watch sent back to its menu from what it does for the page, which it stops at its first
   * safe point (after stop(), if it is not there already, and after a failure the watch does not end
   * itself)
   */
  async backToItsMenu() {
    const { f } = this;
    if (!this.remote || !this.link?.connected || !f.view) return;
    // What went last may still take the watch off its menu: a moment for it
    if (f.view.screen === SCREEN.MENU) await this.screen((x) => x.screen !== SCREEN.MENU, 1500).catch(() => {});
    if (backToMenu(f.view) === null) return;
    try {
      const link = await this.answer(ANSWER.TO_MENU);
      await this.screen(at(SCREEN.MENU, ...FAILED), 10000, link);
    } catch (e) {
      this.log(15, 'menu-failed', plain(e));
    }
  }

  // What is done for the action stops, then the watch (task()); false where nothing can be stopped
  stop() {
    const s = this.stopper;
    if (!this.f.task || !s || this.stopping) return false;
    this.stopper = null;
    this.stopping = true;
    this.changed();
    s();
    return true;
  }

  step(name) {
    this.p.step = name;
    this.changed();
  }

  _progress(done, total) {
    this.p.done = done;
    this.p.total = total;
    this.p.step = '';
    this.changed();
  }

  // The watch restarts, into program, after what is done next: its link going is looked for
  restarts(program, what, ms = 120000) {
    this.expect = { program, what, until: this.clock.now() + ms };
  }

  /*
   * A package sent, its progress shown. Stop: the packets stop, then JBM is sent
   * back to its menu, its answer waited for, and then told to give up (ABORT), which it takes as
   * the Stop it already has; the watch's own firmware is told to give up, as it is after a failure,
   * left half done else and refusing the next one (start-refused). whole() is called once all of it is there
   */
  async send(pkg, whole = () => {}) {
    const { f, link } = this;
    // A JBM from before /sys in pages would refuse it: said before anything goes
    if (pkg.images.some((i) => i.id === IMG.SYS_SPARSE) && f.program === 'jbm' && (f.info ?? 1) < 2) throw new DfuError('jbm-too-old');
    // An answer every few packets, from the watch's firmware too: the browser takes the writes far
    // faster than they go over the air, and without them the page would be the whole image ahead
    // of the watch, its bar at 99% while the radio sends the rest, a JBM's Stop queued
    // behind it all
    const s = new DfuSender(link, { log: this.log, onProgress: (done, total) => this._progress(done, total),
      onWait: (what) => {
        if (what === 'package-check') {
          this.sending = false;
          whole();
        }
        this.step(what);
      }, rspFreq: RSP_FREQ });
    // The menu before the abort, never after: JBM would take the abort's end for a
    // package that failed. Sent once no more packets go, so that none is queued ahead of it;
    // making room, the watch has the menu alone to stop it
    this.stopper = () => (f.program === 'jbm' ?
      s.abort(() => this.answer(ANSWER.TO_MENU).catch((e) => this.log(15, 'menu-failed', plain(e)))) : s.abort());
    this.changed();
    const t0 = this.clock.now();
    this.sending = true;
    try {
      await s.install(pkg);
    } catch (e) {
      if (this.link?.connected && !s.aborted) await s.send(MSG.ABORT, Uint8Array.of(0, 0)).catch(() => {});
      throw e;
    } finally {
      this.sending = false;
    }
    this.stopper = null;
    this.log(5, 'sent', { ms: this.clock.now() - t0 });
  }

  // ---- the actions

  // Why an action cannot be done now, or null if it can
  why(action, file, agreed = false) {
    return actionWhy(action, this.f, file) ?? this.check(action, this.f, file, agreed);
  }

  /**
   * Do it, and wait for its end.
   *
   * @param action  send-jbm, install, update, self-update, load-ram, backup, restore, start, reboot, to-menu,
   *                restart-janus, to-jbm
   * @param o       file, the package for it: { pkg (readPackage's), kind, model (kind.js), checked };
   *                agreed, the user has said that they know there is no way back and that the watch
   *                is on its charger with half its battery; for load-ram, that the program was made
   *                for this watch (rules.js missing());
   *                sink or keep(parts), where a backup goes (backup())
   * @return f.ended: null if it got to its end. Throws the rules' reason, nothing sent, if it
   *         cannot be done
   */
  async run(action, o = {}) {
    const why = this.why(action, o.file, o.agreed);
    if (why) throw new DfuError(why.reason, why);
    this.agreed = !!o.agreed;
    await this[`_${action.replace(/-(.)/g, (_, c) => c.toUpperCase())}`](o);
    return this.f.ended;
  }

  // The checks before a write once more, as the watch is now: an action goes on after a restart
  _still(action, file) {
    const why = this.check(action, this.f, file, this.agreed);
    if (why) throw new DfuError(why.reason, why);
  }

  _sendJbm({ file }) {
    return this.task('send-jbm', async () => {
      this.restarts('jbm', 'jbm-first');
      await this.send(file.pkg);
      this.step('stock-checks');
    });
  }

  _start() {
    return this.task('start', async () => {
      this.restarts('janus', 'janus-starts');
      await this.answer(ANSWER.BOOT);
    });
  }

  // From its menu, or from its screens that say what went wrong, as their Restart button
  _reboot() {
    return this.task('reboot', async () => {
      this.restarts('jbm', 'jbm-restarts');
      await this.answer(ANSWER.REBOOT);
    });
  }

  /*
   * The watch's own firmware put back, as by "Restore vendor firmware" on its menu and the yes to its
   * question. The checks come only after the yes: refused, the watch goes back to its menu; else it
   * restarts, the link going with it, and its own firmware comes up, which is waited for as any
   * restart. On a flash JBM only reads its next start does it, and if that fails JBM is there again,
   * saying why on its menu.
   */
  _restore() {
    return this.task('restore', async () => {
      const no = async (v) => {
        const why = watchWords(v.why) ?? { reason: 'screen-other', screen: v.screen };
        this.p.said = true;
        if (v.screen === SCREEN.RESTORE_REFUSED) await this.answer(ANSWER.CANCEL).catch((e) => this.log(15, 'menu-failed', plain(e)));
        throw new DfuError(why.reason, why);
      };
      const link = await this.answer(ANSWER.RESTORE_ITEM);
      const asks = await this.screen(at(SCREEN.RESTORE_ASK, SCREEN.RESTORE_REFUSED), 10000, link);
      if (asks.screen === SCREEN.RESTORE_REFUSED) return no(asks);
      this.restarts('stock', 'stock-starts');
      try {
        await this.answer(ANSWER.RESTORE);
        const v = await this.screen(at(SCREEN.RESTORING, SCREEN.RESTORE_REFUSED, ...FAILED), 30000, link);
        if (v.screen !== SCREEN.RESTORING) return await no(v);
        return await no(await this.screen(at(...FAILED), 60000, link));
      } catch (e) {
        // It restarts, or the link is lost over it: whoever looks at the watch next sees which
        if (e.reason !== 'link-gone') throw e;
      }
    });
  }

  // From JanusOS, with /sys or its program alone: JBM installs it, JanusOS restarting
  // into its menu first
  _update({ file }) {
    return this.task('update', async () => {
      await this._intoJbm();
      await this.installSteps(file);
    });
  }

  // In an action, from JanusOS to JBM's menu
  async _intoJbm() {
    const { link: before, f: { moves } } = this;
    this.restarts('jbm', 'into-jbm', 60000);
    await reboot(this.link, REBOOT.JBM, { log: this.log });
    this.step('into-jbm');
    await this._until((x) => {
      // As another Bluetooth device it is the user who finds it again: not if it did not go there
      if (moves && this.link && this.link !== before && x.program === 'janus') throw new DfuError('not-back');
      return x.conn === 'on' && x.program === 'jbm' && x.view?.screen === SCREEN.MENU;
    }, moves && this.picks ? 600000 : 90000);
    // What its menu says as it comes up is no word on what is done now (task())
    this.p.seq = this.f.view.seq;
    this.step('');
  }

  /*
   * A program into the watch's RAM, taken by JBM at its menu, JanusOS restarting into that first, and
   * started there. Nothing is written to the flash: the watch's next restart brings back what is installed.
   *
   * It ends as JBM goes, the program begun, and does not wait for it: where that is to be found, if it is heard at
   * all, only the user or an app's scan can say. asksOnly has what a link to it is good for, answersAs() (watches.js) whether
   * it is the one.
   */
  _loadRam({ file }) {
    return this.task('load-ram', async () => {
      const { f } = this;
      if (f.program === 'janus') {
        await this._intoJbm();
        // JBM says what JanusOS cannot: whether it loads one, and which watch it is
        const why = actionWhy('load-ram', { ...f, task: null }, file);
        if (why) throw new DfuError(why.reason, why);
        this._still('load-ram', file);
      }
      const { link, f: { version: jbm } } = this;
      let whole = false;
      // Lost on the way, it is JBM that is there again (gone())
      this.p.watch = true;
      try {
        await this.send(file.pkg, () => {
          // JBM starts it now, whatever it is told
          this.stopper = null;
          whole = true;
        });
        this.p.watch = false;
        this.step('ram-starts');
        await this._until((x) => {
          if (this.link === link && FAILED.includes(x.view?.screen)) throw wentTo(x.view);
          return this.link !== link;
        }, 30000);
      } catch (e) {
        if (!whole || this.link === link) throw e.reason === 'not-back' ? new DfuError('ram-silent') : e;
        await this._tookIt(e, file, jbm);
      }
      this.asksOnly = true;
    });
  }

  /*
   * The link lost (e) with all of the package gone out, and JBM's last answer with it. A JBM that is there again, the
   * same as before, never had it whole; and one that is nowhere has begun it
   */
  async _tookIt(e, file, jbm) {
    const { f } = this;
    // Nobody is asked for a number to find this out
    if (this.expect) this.expect.asked = true;
    this.step('ram-starts');
    try {
      await this._until((x) => x.conn === 'on' && x.version, 65000);
    } catch (x) {
      if (x.reason !== 'not-back') throw x;
      this.expect = null;
      f.hint = null;
      return;
    }
    if (answersAs(f, file)) return;
    throw f.version === jbm ? e : new DfuError('other-version', { program: f.program, version: f.version });
  }

  _toMenu() {
    return this.task('to-menu', async () => {
      const a = backToMenu(this.f.view);
      if (a === null) throw new DfuError('at-menu');
      await this.answer(a);
    });
  }

  _restartJanus() {
    return this.task('restart-janus', async () => {
      this.restarts('janus', 'janus-starts');
      await reboot(this.link, REBOOT.AGAIN, { log: this.log });
    });
  }

  _toJbm() {
    return this.task('to-jbm', async () => {
      this.restarts('jbm', 'into-jbm');
      await reboot(this.link, REBOOT.JBM, { log: this.log });
    });
  }

  /*
   * JBM's own update, from its menu: once it is up, the new JBM starts JanusOS by
   * itself if one is installed, which is where to look for the watch if they are two devices. Refused as it opens on a
   * watch off its charger or below 50%
   */
  _selfUpdate({ file }) {
    return this.task('self-update', async () => {
      const { moves, view } = this.f;
      this.p.watch = true;
      this.restarts(moves && view.canBoot ? 'janus' : 'jbm', 'jbm-starts');
      try {
        await this.send(file.pkg);
      } catch (e) {
        const why = e.code === ERR.USER_REJECT && !this.stopping && powerWhy(this.f.view);
        if (why) throw new DfuError(why.reason, why);
        throw e;
      }
    });
  }

  // JanusOS installed, or updated with /sys or without, from JBM's menu
  _install({ file }) {
    return this.task('install', () => this.installSteps(file));
  }

  /*
   * The install's steps, in an action: asked for from JBM's menu, which begins it only on
   * its charger with 50%, takes the watch over the first time, and waits for JanusOS; then the
   * package, which the watch reads back, and starts. From its waiting for JanusOS, as after a
   * takeover cut short, the package alone
   */
  async installSteps(file) {
    const { f } = this;
    this.p.watch = true;
    const v0 = f.view;
    if (!v0) throw new DfuError('no-screen');
    this._still('install', file);
    if (v0.screen !== SCREEN.WAITING) {
      const link = await this.answer(ANSWER.INSTALL);
      // Stop gives up the wait for the watch's next screen: not before there is one
      this.stopper = () => { for (const w of this.screenWaits.splice(0)) w.no(new DfuError('stopped')); };
      this.changed();
      const v = await this.offMenu(at(SCREEN.WAITING, ...FAILED), 120000, link);
      if (v.screen !== SCREEN.WAITING) throw wentTo(v);
      this.log(5, 'taken-over');
      f.takenOver = true;
    }
    this.restarts('janus', 'janus-trial', 300000);
    await this.send(file.pkg);
    // From now, not from before the send, which may take minutes: JBM reads it back first
    this.restarts('janus', 'janus-trial', 300000);
    this.step('jbm-checks');
  }

  _sleep(ms) { return new Promise((r) => this.clock.setTimeout(r, ms)); }

  // Until fn(f) holds, the watch connected again meanwhile as it does; at most ms, and not once the user let it go
  async _until(fn, ms) {
    const end = this.clock.now() + ms;
    while (!fn(this.f)) {
      if (this.left) throw new DfuError('stopped');
      if (this.clock.now() > end) throw new DfuError('not-back');
      await this._sleep(250);
    }
  }

  /*
   * A backup of the whole chip, from its first page: asked for from the menu, which begins it only
   * on its charger with 50%. Stop, or the link lost, ends it on the watch too. It goes to sink as it
   * comes, { write(bytes), close(), abort() } as a browser's file is, or without one, held in memory
   * until its end, to keep(parts)
   */
  _backup({ sink = null, keep = () => {} }) {
    return this.task('backup', async () => {
      const { f } = this;
      this.p.watch = true;
      try {
        const link = await this.answer(ANSWER.BACKUP);
        const v = await this.offMenu(at(SCREEN.BACKING_UP, ...FAILED), 10000, link);
        if (v.screen !== SCREEN.BACKING_UP) throw wentTo(v);
      } catch (e) {
        await sink?.abort().catch(() => {});
        throw e;
      }
      // The receiver counts pages, the bar bytes
      const bytes = (n) => n * (b.geometry?.pageSize ?? 0);
      const b = new BackupReceiver(this.link, { log: this.log, watch: told(f.watch), sink,
        onProgress: (pages, total) => this._progress(bytes(pages), bytes(total)) });
      this.stopper = () => b.abort();
      this.changed();
      try {
        const g = await b.info();
        f.nand = { pageSize: g.pageSize, spareSize: g.spareSize, pagesPerBlock: g.pagesPerBlock, blocks: g.blocks };
        if (!f.ftab) {
          f.nandId = g.id;
          // JBM did not say which table the boot loader goes by. The one at 0x0 is the watch's own firmware's, whoever
          // starts it now; only a JBM from before 0.0.1 wrote its places there
          f.ftab = await b.peek(0, 1);
        }
        this.facts();
        await b.run();
        await b.end(true);
      } catch (e) {
        await b.sink?.abort().catch(() => {});
        // The watch told why it is not whole, back to its menu; not after Stop, which sends it
        // there itself, nor over a link gone, which ends it there
        if (this.link?.connected && !this.stopping) await b.end(endStatus(e)).catch(() => {});
        throw e;
      }
      this.stopper = null;
      if (b.sink) await b.sink.close();
      else keep(b.fileParts());
      this.log(5, 'backed-up', { pages: b.taken });
    });
  }
}
